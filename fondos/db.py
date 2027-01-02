"""Acceso a Postgres (Supabase) con conexión directa. La URL va en la variable DATABASE_URL."""
from __future__ import annotations

import datetime as dt
import os
import pickle
import sys
from array import array
from itertools import accumulate

from .ingesta import FondoIngesta
from .validacion import Serie, sin_saltos
from .nucleo.metricas import rendimiento_reciente


def reducir(serie: Serie) -> Serie:
    """Último dato de cada semana ISO y de cada mes: lo que usan las métricas (los días intermedios no)."""
    semana: dict[tuple, dt.date] = {}
    mes: dict[tuple, dt.date] = {}
    for f in sorted(serie):
        semana[f.isocalendar()[:2]] = f
        mes[(f.year, f.month)] = f
    return {f: serie[f] for f in sorted(set(semana.values()) | set(mes.values()))}


def abrir_paquete(calendario: str, base, decimales, pasos, valores) -> tuple[list[int], list[float]]:
    """Un paquete de valor_anual → (días, valores), igual que la vista fondos.valor_anual_abierto (se abre aquí: baja menos)."""
    dias = [d for d, bit in enumerate(calendario) if bit == '1']
    if valores is None:
        valores = [n / 10 ** decimales for n in accumulate(pasos, initial=base)][1:]
    return dias, valores


def mezclar_paquetes(guardados: dict, presentes, nuevos) -> dict:
    """Paquetes anuales {(isin, año): (días, valores)}: los de la caché, con los nuevos encima, sin los que ya no
    están en la base (presentes: [(isin, [años])]). Arrays compactos: la caché ocupa ~10 bytes por valor."""
    for isin, ano, ds, vs in nuevos:
        guardados[(isin, ano)] = (array('h', ds), array('d', vs))
    vivos = {(i, a) for i, anos in presentes for a in anos}
    return {k: v for k, v in guardados.items() if k in vivos}


def empaquetar(filas: list[tuple]) -> tuple[list[tuple], dict[str, tuple[list, list, list]]]:
    """Filas (isin, ventana, nombre, valor, percentil) → claves [(id, ventana, nombre)] y {isin: (ids, valores, percentiles)},
    como las guardan metrica_clave y metrica_paquete."""
    ids = {k: n for n, k in enumerate(sorted({(v, n) for _, v, n, _, _ in filas}), 1)}
    por_fondo: dict[str, tuple[list, list, list]] = {}
    for isin, ventana, nombre, valor, percentil in filas:
        for lista, x in zip(por_fondo.setdefault(isin, ([], [], [])), (ids[(ventana, nombre)], valor, percentil)):
            lista.append(x)
    return [(n, *k) for k, n in ids.items()], por_fondo


def leer_cache(ruta: str | None) -> tuple[dict, dt.datetime | None]:
    """Caché de precios de la ejecución anterior; sin ella (o rota), vacía: se baja todo."""
    try:
        with open(ruta, 'rb') as f:  # solo la escribe esta tarea (caché de Actions del repositorio)
            c = pickle.load(f)
        return c['paquetes'], c['marca']
    except Exception:  # sin ruta, sin fichero o de otra versión
        return {}, None


def escribir_cache(ruta: str | None, paquetes: dict, marca: dt.datetime):
    if ruta:
        with open(ruta + '.tmp', 'wb') as f:
            pickle.dump({'paquetes': paquetes, 'marca': marca}, f, protocol=pickle.HIGHEST_PROTOCOL)
        os.replace(ruta + '.tmp', ruta)


class Repo:
    def __init__(self, url: str | None = None):
        import psycopg
        url = url or os.environ.get('DATABASE_URL')
        if not url:
            sys.exit('Falta DATABASE_URL (cadena de conexión de Supabase, «Session pooler»).')
        # prepare_threshold=None: funciona también tras el pooler de Supabase en modo transacción
        # keepalives_idle: las esperas por 429 de Morningstar dejan la conexión parada hasta 10 min y la red la cortaría
        self.cx = psycopg.connect(url, autocommit=True, prepare_threshold=None, keepalives_idle=60)

    def _filas(self, sql, params=()):
        with self.cx.cursor() as c:
            c.execute(sql, params)
            return c.fetchall()

    def _ejecutar(self, sql, params=()):
        with self.cx.cursor() as c:
            c.execute(sql, params)

    # ------------------------------------------------------------ fondos
    def fondos_para_ingesta(self) -> list[FondoIngesta]:
        filas = self._filas("""
            select f.isin, f.nombre, f.ms_id, f.yahoo_ticker, f.divisa, d.isin is not null,
                   v.ultima, coalesce(v.n_anyo, 0), f.historico_diario
            from fondos.fondo f
            left join fondos.fondo_diario d using (isin)
            left join lateral (
              select max(dia) as ultima, count(*) filter (where dia > current_date - 365) as n_anyo
              from (select ano, calendario from fondos.valor_anual  -- los dos últimos años bastan
                    where fondo_id = f.id order by ano desc limit 2) a
              cross join generate_series(0, 365) i cross join lateral (select make_date(a.ano, 1, 1) + i as dia) x
              where get_bit(a.calendario, i) = 1) v on true
            where f.en_universo or d.isin is not null""")
        return [FondoIngesta(*f) for f in filas]

    def guardar_fondo(self, f: dict):
        """Una ficha. La capitalización media (en la divisa de la cartera) y el patrimonio del resumen de cotización (en la
        divisa de la clase) se guardan en euros con el último cambio del BCE (sin cambio conocido, se queda lo que había)."""
        en_divisa = {col: (f.get(col), f.get(div)) for col, div in
                     (('capitalizacion_media', 'divisa_cartera'), ('patrimonio_meur', 'divisa_patrimonio')) if f.get(div)}
        self.guardar_fondos([{**f, **{col: None for col in en_divisa}}])
        for col, (valor, divisa) in en_divisa.items():
            if valor and divisa == 'GBX':  # peniques: el BCE solo da la libra
                valor, divisa = valor / 100, 'GBP'
            if valor:
                self._ejecutar(f"""
                    update fondos.fondo set {col} = round((%s / x.por_eur)::numeric, 2)
                    from (select 1.0 as por_eur where %s = 'EUR'
                          union all (select por_eur from fondos.tipo_cambio where divisa = %s order by fecha desc limit 1)) x
                    where isin = %s""", (valor, divisa, divisa, f['isin']))

    def guardar_fondos(self, fichas: list[dict]):
        """Muchas fichas en un solo viaje a la base (fila a fila, el universo tarda horas)."""
        if not fichas:
            return
        with self.cx.cursor() as c:
            c.executemany(self._SQL_FONDO, fichas)

    _SQL_FONDO = ("""
            insert into fondos.fondo (isin, nombre, ms_id, fund_id, categoria, divisa, ter, fecha_lanzamiento, patrimonio_meur,
                                      inversion_minima, estilo_rv, estilo_rf, capitalizacion_media, duracion_efectiva,
                                      vencimiento_efectivo, calidad_media, gestion, srri, distribucion)
            values (%(isin)s, %(nombre)s, %(ms_id)s, %(fund_id)s, %(categoria)s, %(divisa)s, %(ter)s,
                    %(fecha_lanzamiento)s, %(patrimonio_meur)s, %(inversion_minima)s, %(estilo_rv)s, %(estilo_rf)s,
                    %(capitalizacion_media)s, %(duracion_efectiva)s, %(vencimiento_efectivo)s, %(calidad_media)s, %(gestion)s, %(srri)s, %(distribucion)s)
            on conflict (isin) do update set
              nombre = excluded.nombre,
              ms_id = coalesce(excluded.ms_id, fondo.ms_id),
              fund_id = coalesce(excluded.fund_id, fondo.fund_id),
              patrimonio_meur = coalesce(excluded.patrimonio_meur, fondo.patrimonio_meur),
              inversion_minima = coalesce(excluded.inversion_minima, fondo.inversion_minima),
              categoria = coalesce(excluded.categoria, fondo.categoria),
              divisa = coalesce(excluded.divisa, fondo.divisa),
              ter = coalesce(excluded.ter, fondo.ter),
              fecha_lanzamiento = coalesce(excluded.fecha_lanzamiento, fondo.fecha_lanzamiento),
              estilo_rv = coalesce(excluded.estilo_rv, fondo.estilo_rv),
              estilo_rf = coalesce(excluded.estilo_rf, fondo.estilo_rf),
              capitalizacion_media = coalesce(excluded.capitalizacion_media, fondo.capitalizacion_media),
              duracion_efectiva = coalesce(excluded.duracion_efectiva, fondo.duracion_efectiva),
              vencimiento_efectivo = coalesce(excluded.vencimiento_efectivo, fondo.vencimiento_efectivo),
              calidad_media = coalesce(excluded.calidad_media, fondo.calidad_media),
              gestion = coalesce(excluded.gestion, fondo.gestion),
              srri = coalesce(excluded.srri, fondo.srri),
              distribucion = coalesce(excluded.distribucion, fondo.distribucion),
              actualizado_en = now()""")

    # ------------------------------------------------------------ composición (X-Ray)
    def fondos_para_composicion(self, tanda: int) -> list[tuple[str, str]]:
        """(isin, ms_id) que toca descargar: todos una vez al mes (también los de MyInvestor que aún no están en el universo:
        sin ficha reciente, los jóvenes no entrarían al cumplir el año):
        primero los míos, después los que nunca se han descargado y luego los más antiguos."""
        return self._filas("""
            select f.isin, f.ms_id
            from fondos.fondo f
            left join fondos.fondo_diario d using (isin)
            left join fondos.composicion c using (isin)
            where (f.en_universo or d.isin is not null or exists (select 1 from fondos.myinvestor v where v.isin = f.isin and v.abierto))
              and f.ms_id is not null
              and (c.isin is null or c.descargada_en < now() - interval '27 days')
            order by d.isin is null, c.descargada_en nulls first, f.isin
            limit %s""", (tanda,))

    def guardar_composicion(self, isin: str, fecha: dt.date | None, datos: dict):
        """Una descarga floja no pisa lo bueno: sin desglose se queda el anterior, y si esta vez no llegan todas las posiciones,
        se quedan las completas de antes con su fecha (`fecha_posiciones`)."""
        from psycopg.types.json import Jsonb
        self._ejecutar('select fondos.guardar_composicion(%s, %s, %s)', (isin, fecha, Jsonb(datos)))
        self.guardar_historial_rf(isin, fecha, datos)

    def guardar_historial_rf(self, isin: str, fecha: dt.date | None, datos: dict):
        """Estadísticas de renta fija de la cartera publicada en historial_rf (composicion solo guarda la última)."""
        s = datos.get('estadisticas_rf')
        if not fecha or not isinstance(s, dict):
            return
        self._ejecutar("""
            insert into fondos.historial_rf (fondo_id, fecha_cartera, tir, rendimiento, duracion, vencimiento, calidad)
            select id, %s, %s, %s, %s, %s, %s from fondos.fondo where isin = %s
            on conflict (fondo_id, fecha_cartera) do update set tir = excluded.tir, rendimiento = excluded.rendimiento,
              duracion = excluded.duracion, vencimiento = excluded.vencimiento, calidad = excluded.calidad""",
            (fecha, s.get('YieldToMaturity'), s.get('CurrentYield'), s.get('ModifiedDuration'), s.get('EffectiveMaturity'),
             s.get('AverageCreditQualityCode'), isin))

    def guardar_gestion(self, isin: str, gestion: dict):
        """Gestora y equipo gestor en la ficha; si el equipo cambia, una línea en cambio_gestor."""
        from psycopg.types.json import Jsonb
        from .proveedores.morningstar import cambio_gestores
        filas = self._filas('select id, gestores from fondos.fondo where isin = %s', (isin,))
        if not filas:
            return
        fondo_id, antes = filas[0]
        if cambio := cambio_gestores(antes, gestion.get('gestores')):
            self._ejecutar("""
                insert into fondos.cambio_gestor (fondo_id, fecha, entran, salen, salen_desde)
                values (%s, current_date, %s, %s, %s::date[])
                on conflict (fondo_id, fecha) do update set entran = excluded.entran, salen = excluded.salen,
                  salen_desde = excluded.salen_desde""",
                (fondo_id, *cambio))
        self._ejecutar("""
            update fondos.fondo set gestora = coalesce(%s, gestora), gestores = coalesce(%s, gestores) where id = %s""",
            (gestion.get('gestora'), Jsonb(gestion['gestores']) if gestion.get('gestores') else None, fondo_id))

    def guardar_historial_patrimonio(self):
        """Patrimonio de hoy de los fondos del universo (y diarios) en historial_patrimonio, solo si ha cambiado."""
        self._ejecutar("""
            insert into fondos.historial_patrimonio (fondo_id, fecha, patrimonio_meur)
            select f.id, current_date, f.patrimonio_meur
            from fondos.fondo f
            left join lateral (select h.patrimonio_meur from fondos.historial_patrimonio h where h.fondo_id = f.id
                               order by h.fecha desc limit 1) u on true
            where f.patrimonio_meur is not null and (f.en_universo or f.isin in (select isin from fondos.fondo_diario))
              and u.patrimonio_meur is distinct from f.patrimonio_meur
            on conflict (fondo_id, fecha) do update set patrimonio_meur = excluded.patrimonio_meur""")

    def guardar_myinvestor(self, filas: list[dict]):
        """Sustituye el catálogo de MyInvestor entero, en una transacción."""
        with self.cx.transaction(), self.cx.cursor() as c:
            c.execute('delete from fondos.myinvestor')
            c.executemany('insert into fondos.myinvestor (isin, nombre, gestora, ter, minimo, sin_retrocesion, abierto) '
                          'values (%(isin)s, %(nombre)s, %(gestora)s, %(ter)s, %(minimo)s, %(sin_retrocesion)s, %(abierto)s)', filas)

    def myinvestor_sin_ficha(self, tope: int) -> list[str]:
        """ISIN del catálogo de MyInvestor (abiertos) que aún no tienen ficha."""
        return [r[0] for r in self._filas('''select m.isin from fondos.myinvestor m left join fondos.fondo f using (isin)
                                             where f.isin is null and m.abierto order by m.isin limit %s''', (tope,))]

    def resumen_myinvestor(self) -> tuple[int, int]:
        """(fondos del catálogo de MyInvestor con ficha de Morningstar, de ellos en el universo)."""
        return self._filas('select count(f.isin), count(*) filter (where f.en_universo) '
                           'from fondos.myinvestor m left join fondos.fondo f using (isin)')[0]

    def marcar_universo(self, min_patrimonio_meur: float, min_anos: int, tope: int, max_minima: float) -> int:
        return self._filas('select fondos.marcar_universo(%s, %s, %s, %s)',
                           (min_patrimonio_meur, min_anos, tope, max_minima))[0][0]

    def n_universo(self) -> int:
        return self._filas('select count(*)::int from fondos.fondo where en_universo')[0][0]

    def limpiar_valores(self) -> int:
        """Borra los valores de los fondos que ya no están en el universo ni se siguen a diario."""
        return self._filas('select fondos.limpiar_valores()')[0][0]

    def resumen_minimas(self) -> tuple:
        """(fichas con inversión mínima, fichas en total): para saber si Morningstar da el dato."""
        return self._filas('select count(inversion_minima), count(*) from fondos.fondo')[0]

    def marcar_historico_diario(self, isin: str):
        self._ejecutar('update fondos.fondo set historico_diario = true where isin = %s', (isin,))

    def guardar_ticker(self, isin: str, ticker: str):
        self._ejecutar('update fondos.fondo set yahoo_ticker = %s where isin = %s', (ticker, isin))

    def seguir(self, isin: str):
        self._ejecutar('insert into fondos.seguimiento (isin) values (%s) on conflict do nothing', (isin,))

    # ------------------------------------------------------------ valores
    def valores(self, isin: str, desde: dt.date) -> Serie:
        return {f: float(v) for f, v in self._filas(
            'select fecha, valor from fondos.valor_liquidativo where isin = %s and fecha >= %s', (isin, desde))}

    def guardar_valores(self, isin: str, serie: Serie, divisa: str, fuente: str):
        """Mezcla la serie en los paquetes anuales del fondo (la divisa es la de su ficha)."""
        fechas = sorted(serie)
        self._ejecutar('select fondos.guardar_valores(%s, %s::date[], %s::double precision[], %s)',
                       (isin, fechas, [float(serie[f]) for f in fechas], fuente))

    def registrar(self, fuente: str, isin: str | None, estado: str, mensaje: str):
        self._ejecutar('insert into fondos.registro_descarga (fuente, isin, estado, mensaje) values (%s, %s, %s, %s)',
                       (fuente, isin, estado, mensaje[:2000]))

    # ------------------------------------------------------------ BCE
    def divisas(self) -> list[str]:
        return [d for (d,) in self._filas("""
            select distinct f.divisa from fondos.fondo f left join fondos.fondo_diario d using (isin)
            where f.divisa is not null and f.divisa <> 'EUR' and (f.en_universo or d.isin is not null)""")]

    def ultima_fecha_tipo(self, divisa: str) -> dt.date | None:
        return self._filas('select max(fecha) from fondos.tipo_cambio where divisa = %s', (divisa,))[0][0]

    def guardar_tipos(self, divisa: str, serie: dict):
        with self.cx.cursor() as c:
            c.executemany('insert into fondos.tipo_cambio (fecha, divisa, por_eur) values (%s, %s, %s) '
                          'on conflict (fecha, divisa) do update set por_eur = excluded.por_eur',
                          [(f, divisa, v) for f, v in sorted(serie.items())])

    def ultima_fecha_estr(self) -> dt.date | None:
        return self._filas('select max(fecha) from fondos.tipo_interes')[0][0]

    def guardar_estr(self, serie: dict):
        with self.cx.cursor() as c:
            c.executemany('insert into fondos.tipo_interes (fecha, estr) values (%s, %s) '
                          'on conflict (fecha) do update set estr = excluded.estr', sorted(serie.items()))

    # ------------------------------------------------------------ métricas
    def datos_metricas(self) -> dict:
        """Todo lo que necesita calculo.calcular: fondos (universo, diarios y sustitutos), valores, tipos, €STR…"""
        fondos = {isin: {'categoria': cat, 'divisa': div, 'indice_id': iid, 'en_universo': uni, 'fund_id': fid,
                         'ter': None if ter is None else float(ter), 'gestion': ges, 'tir': None if tir is None else float(tir),
                         'patrimonio_meur': None if pat is None else float(pat),
                         'gestor_anos': None if ges_a is None else float(ges_a), 'distribucion': dis, 'myinvestor': mi}
                  for isin, cat, div, iid, uni, fid, ter, ges, tir, pat, ges_a, dis, mi in self._filas("""
            select f.isin, f.categoria, f.divisa, f.indice_id, f.en_universo, f.fund_id, f.ter, f.gestion,
                   case when jsonb_typeof(c.datos->'estadisticas_rf'->'YieldToMaturity') = 'number'
                        then (c.datos->'estadisticas_rf'->>'YieldToMaturity')::numeric end,  -- TIR de la última cartera, %
                   f.patrimonio_meur,
                   (select (current_date - min((g->>'desde')::date)) / 365.25  -- el más veterano del equipo
                    from jsonb_array_elements(case when jsonb_typeof(f.gestores) = 'array' then f.gestores end) g),
                   f.distribucion,
                   exists (select 1 from fondos.myinvestor v where v.isin = f.isin and v.abierto)
            from fondos.fondo f
            left join fondos.composicion c using (isin)
            where f.en_universo or f.isin in (select isin from fondos.fondo_diario)""")}
        valores: dict[str, dict] = {}
        # Cada fondo se reduce a su último dato de cada semana y de cada mes (los ~11 millones de valores diarios se
        # quedan en los arrays compactos de los paquetes).
        # monetarios y renta fija a corto guardan además sus últimos ~15 meses diarios: su rendimiento reciente (1M) necesita días
        diarios: dict[str, dict] = {}
        desde = dt.date.today() - dt.timedelta(days=460)

        def guardar(isin, dias):
            dias = sin_saltos(dias)
            valores[isin] = reducir(dias)
            if rendimiento_reciente(fondos.get(isin, {}).get('categoria')):
                diarios[isin] = {f: v for f, v in dias.items() if f >= desde}

        # Egress: en Actions (CACHE_PRECIOS) los paquetes de la ejecución anterior se guardan en la caché de GitHub y de la
        # base solo bajan los cambiados desde entonces (trigger de valor_anual.actualizado) y los que no estaban.
        ruta = os.environ.get('CACHE_PRECIOS')
        guardados, marca = leer_cache(ruta)
        universo = 'f.en_universo or f.isin in (select isin from fondos.fondo_diario)'
        with self.cx.transaction():
            # margen por si otra escritura empezó antes y confirmó después (diario y universo no corren a la vez)
            ahora = self._filas("select now() - interval '10 minutes'")[0][0]
            presentes = self._filas(f"""select f.isin, array_agg(a.ano) from fondos.valor_anual a
                                        join fondos.fondo f on f.id = a.fondo_id where {universo} group by f.isin""")
            faltan = [(i, a) for i, anos in presentes for a in anos if (i, a) not in guardados]
            with self.cx.cursor(name='paquetes') as c:
                c.itersize = 500
                c.execute(f"""select f.isin, a.ano, a.calendario, a.base, a.decimales, a.pasos, a.valores
                              from fondos.valor_anual a
                              join fondos.fondo f on f.id = a.fondo_id
                              where ({universo}) and (a.actualizado > coalesce(%s::timestamptz, '-infinity')
                                or (f.isin, a.ano) in (select * from unnest(%s::text[], %s::smallint[])))""",
                          (marca, [i for i, _ in faltan], [a for _, a in faltan]))
                paquetes = mezclar_paquetes(guardados, presentes, ((i, a, *abrir_paquete(*p)) for i, a, *p in c))
        escribir_cache(ruta, paquetes, ahora)

        actual, dias = None, {}
        for (isin, ano), (ds, vs) in sorted(paquetes.items()):
            if isin != actual:
                if actual:
                    guardar(actual, dias)
                actual, dias = isin, {}
            inicio = dt.date(ano, 1, 1)
            for d, v in zip(ds, vs):
                dias[inicio + dt.timedelta(days=d)] = v
        if actual:
            guardar(actual, dias)
        tipos: dict[str, dict] = {}
        for fecha, divisa, por_eur in self._filas('select fecha, divisa, por_eur from fondos.tipo_cambio'):
            tipos.setdefault(divisa, {})[fecha] = float(por_eur)
        estr = {f: float(v) for f, v in self._filas('select fecha, estr from fondos.tipo_interes')}
        indices = {i: {'proxy_isin': p, 'componentes': c}
                   for i, p, c in self._filas('select id, proxy_isin, componentes from fondos.indice')}
        categorias = {cat: {'indice_id': iid, 'metodo': met}
                      for cat, iid, met in self._filas('select categoria, indice_id, metodo from fondos.categoria_referencia')}
        pesos: dict[int, dict[str, float]] = {}
        for cid, isin, peso in self._filas('''select cf.cartera_id, cf.isin, cf.peso from fondos.cartera_fondo cf
                                        join fondos.cartera c on c.id = cf.cartera_id where not c.archivada'''):
            pesos.setdefault(cid, {})[isin] = float(peso)
        redundante = self._filas("select valor from fondos.ajuste where clave = 'redundante_correlacion'")
        patrimonio: dict[str, dict] = {}  # para los flujos
        for isin, fecha, pat in self._filas('''select f.isin, h.fecha, h.patrimonio_meur from fondos.historial_patrimonio h
                                               join fondos.fondo f on f.id = h.fondo_id'''):
            patrimonio.setdefault(isin, {})[fecha] = float(pat)
        return {'fondos': fondos, 'valores': valores, 'diarios': diarios, 'tipos': tipos, 'estr': estr,
                'indices': indices, 'categorias': categorias, 'carteras': {c: list(p) for c, p in pesos.items()}, 'pesos': pesos,
                'redundante': float(redundante[0][0]) if redundante else 0.95, 'patrimonio': patrimonio}

    def guardar_metricas(self, filas: list[tuple], refs: dict[str, tuple]):
        """Sustituye todas las métricas y las series de referencia de una vez, en una transacción: nunca se ven a medias
        (truncate no deja filas muertas; mientras dura la carga, las lecturas esperan unos segundos)."""
        claves, por_fondo = empaquetar(filas)
        ids = dict(self._filas('select isin, id from fondos.fondo where isin = any(%s)', (list(por_fondo),)))
        with self.cx.transaction(), self.cx.cursor() as c:
            c.execute('truncate fondos.metrica_clave, fondos.metrica_paquete, fondos.referencia_serie')
            c.executemany('insert into fondos.metrica_clave (id, ventana, nombre) values (%s, %s, %s)', claves)
            with c.copy('copy fondos.metrica_paquete (fondo_id, claves, valores, percentiles) from stdin') as cp:
                for isin, paquete in por_fondo.items():
                    cp.write_row((ids[isin], *paquete))
            c.executemany('insert into fondos.referencia_serie (clave, semanas, valores_semana, meses, valores_mes) '
                          'values (%s, %s, %s, %s, %s)', [(k, *v) for k, v in refs.items()])

    # ------------------------------------------------------------ estado
    def resumen(self) -> list[tuple]:
        """Por fondo seguido: nombre, isin, nº de valores, primero, último, fuentes, días hábiles del mayor hueco."""
        return self._filas("""
            with v as (
              select isin, fecha, fuente, fecha - lag(fecha) over (partition by isin order by fecha) as salto
              from fondos.valor_liquidativo where isin in (select isin from fondos.fondo_diario))
            select f.nombre, f.isin, count(v.fecha), min(v.fecha), max(v.fecha),
                   string_agg(distinct v.fuente, '+'), coalesce(max(v.salto), 0)
            from fondos.fondo f join fondos.fondo_diario d using (isin)
            left join v using (isin)
            group by f.nombre, f.isin order by f.nombre""")

    # ------------------------------------------------------------ vigilancia (fondos/vigilancia.py)
    def descargas_por_fuente(self, desde: dt.datetime) -> dict[str, int]:
        """Descargas de precios buenas (ok o aviso) por fuente desde `desde`: si Morningstar falla, crece el respaldo."""
        return dict(self._filas("""
            select fuente, count(*)::int from fondos.registro_descarga
            where ts >= %s and estado in ('ok', 'aviso') and fuente in ('morningstar', 'yahoo', 'ft')
              and mensaje not like 'composición%%' group by fuente""", (desde,)))

    def ultimos_precios_carteras(self) -> list[tuple[str, dt.date | None]]:
        """(nombre, fecha del último precio) de cada fondo de mis carteras sin archivar."""
        return self._filas("""
            select f.nombre, (select max(v.fecha) from fondos.valor_liquidativo v where v.isin = f.isin)
            from fondos.fondo f
            where f.isin in (select cf.isin from fondos.cartera_fondo cf join fondos.cartera c on c.id = cf.cartera_id
                             where not c.archivada)
            order by f.nombre""")

    def sin_dato_universo(self) -> tuple[float, float, float]:
        """Parte del universo sin TER, sin categoría y con la ficha sin refrescar en 90 días."""
        a, b, c = self._filas("""select coalesce(avg((ter is null)::int), 0), coalesce(avg((categoria is null)::int), 0),
                                        coalesce(avg((actualizado_en < now() - interval '90 days')::int), 0)
                                 from fondos.fondo where en_universo""")[0]
        return float(a), float(b), float(c)

    def ultimo_mensaje(self, fuente: str, prefijo: str) -> str | None:
        f = self._filas("""select mensaje from fondos.registro_descarga where fuente = %s and mensaje like %s
                           order by ts desc limit 1""", (fuente, prefijo + '%'))
        return f[0][0] if f else None

    def borrar_registro_antiguo(self):
        """registro_descarga solo guarda 90 días."""
        self._ejecutar("delete from fondos.registro_descarga where ts < now() - interval '90 days'")

    def guardar_notas(self, lunes: dt.date, notas: list[tuple]):
        """Las notas de la semana del lunes dado (sustituye las que hubiera); se guardan 13 meses."""
        with self.cx.transaction(), self.cx.cursor() as c:
            c.execute('delete from fondos.nota_paquete where fecha = %s or fecha < %s',
                      (lunes, lunes - dt.timedelta(days=400)))
            if not notas:
                return
            c.execute("""
                insert into fondos.nota_paquete (fecha, fondos, notas, percentiles, solo_3a)
                select %s, array_agg(f.id order by f.id), array_agg(x.nota order by f.id),
                       array_agg(x.percentil order by f.id), array_agg(x.solo_3a order by f.id)
                from unnest(%s::text[], %s::real[], %s::real[], %s::boolean[]) as x(isin, nota, percentil, solo_3a)
                join fondos.fondo f using (isin)""", (lunes, *map(list, zip(*notas))))

    def guardar_foto(self, lunes: dt.date, notas: list[tuple]) -> bool:
        """Foto de las notas publicadas, una por mes natural (índice único `nota_foto_mes`), que no se reescribe nunca: con
        ella se mide después si la nota acierta. True si la ha guardado; False si el mes ya tenía."""
        if not notas:
            return False
        isins, valores, percentiles, _ = map(list, zip(*notas))
        with self.cx.cursor() as c:
            c.execute("""
                insert into fondos.nota_foto (fecha, fondos, notas, percentiles)
                select %s, array_agg(f.id order by f.id), array_agg(x.nota order by f.id), array_agg(x.percentil order by f.id)
                from unnest(%s::text[], %s::real[], %s::real[]) as x(isin, nota, percentil)
                join fondos.fondo f using (isin)
                on conflict do nothing""", (lunes, isins, valores, percentiles))
            return c.rowcount == 1

    def fotos_por_medir(self, plazos: tuple[int, ...], margen: int) -> list[tuple[dt.date, int]]:
        """(foto, semanas) de las notas publicadas con el plazo vencido (y `margen` semanas más) que aún no se han medido."""
        return self._filas("""select n.fecha, p.semanas from fondos.nota_foto n cross join unnest(%s::int[]) p(semanas)
                              where n.fecha + 7 * (p.semanas + %s) <= current_date
                                and not exists (select 1 from fondos.nota_fiabilidad f
                                                where f.origen = 'publicada' and f.foto = n.fecha and f.semanas = p.semanas)
                              order by 1, 2""", (list(plazos), margen))

    def foto_notas(self, fecha: dt.date) -> tuple[list[tuple[str, float | None]], dict[str, dict]]:
        """La foto de una semana: [(isin, percentil)] y las fichas de sus fondos, también de los que ya no están en el universo."""
        filas = self._filas("""select f.isin, x.percentil, f.categoria, f.fund_id, f.ter, f.distribucion, f.gestion
                               from fondos.nota_foto n cross join unnest(n.fondos, n.percentiles) x(id, percentil)
                               join fondos.fondo f on f.id = x.id where n.fecha = %s""", (fecha,))
        return [(i, p) for i, p, *_ in filas], {i: {'categoria': cat, 'fund_id': fid, 'ter': None if ter is None else float(ter),
                                                    'distribucion': dis, 'gestion': ges} for i, _, cat, fid, ter, dis, ges in filas}

    def guardar_fiabilidad(self, origen: str, filas: list[tuple]):
        """Filas (foto, semanas, grupo, quintil, n, sin_dato, bate, exceso, caida). Las publicadas se añaden; la reconstrucción se
        sustituye entera."""
        with self.cx.transaction(), self.cx.cursor() as c:
            if origen == 'reconstruida':
                c.execute("delete from fondos.nota_fiabilidad where origen = 'reconstruida'")
            c.executemany("""insert into fondos.nota_fiabilidad (origen, foto, semanas, grupo, quintil, n, sin_dato, bate, exceso, caida)
                             values (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)""", [(origen, *f) for f in filas])

    def guardar_diversificacion(self, filas: list[tuple], pesos: dict[int, dict[str, float]], mejoras: list[tuple]):
        """Sustituye la diversificación y las mejoras de todas las carteras y anota con qué fondos y pesos de cada una se
        calcularon (la web avisa si la cartera ha cambiado desde entonces). En una transacción, con truncate: mientras dura la carga, las
        lecturas esperan unos segundos."""
        with self.cx.transaction(), self.cx.cursor() as c:
            c.execute('truncate fondos.diversificacion, fondos.diversificacion_base, fondos.cartera_mejora')
            with c.copy('copy fondos.diversificacion (cartera_id, isin, correlacion, percentil) from stdin') as cp:
                for fila in filas:
                    cp.write_row(fila)
            with c.copy('copy fondos.cartera_mejora (cartera_id, sale, entra, sharpe_3a, sharpe_5a, rentabilidad_3a, '
                        'volatilidad_3a, caida_3a, misma_categoria, myinvestor, orden) from stdin') as cp:
                for fila in mejoras:
                    cp.write_row(fila)
            c.executemany('insert into fondos.diversificacion_base (cartera_id, isins, pesos) values (%s, %s, %s)',
                          [(cid, sorted(ps), [ps[i] for i in sorted(ps)]) for cid, ps in pesos.items()])

    def precalcular(self):
        """Deja hecho lo que la web pediría lento (screener, puestos, mercado y referencias por categoría): tabla `precalculado`.
        Va antes de `avisar`, que es lo que hace que el navegador vuelva a leer."""
        self._ejecutar('select fondos.precalcular()')

    def horas_desde_metricas(self) -> float | None:
        """Horas desde las últimas métricas sin alarmas; None si no consta ninguna."""
        h = self._filas("""select extract(epoch from now() - max(ts)) / 3600 from fondos.registro_descarga
                           where fuente = 'vigilancia' and estado = 'ok' and mensaje like 'métricas:%%'""")[0][0]
        return None if h is None else float(h)

    def n_metricas(self) -> int:
        return self._filas('select coalesce(sum(cardinality(claves)), 0)::int from fondos.metrica_paquete')[0][0]

    def errores_recientes(self, horas: int = 36) -> list[tuple]:
        return self._filas("""select ts, fuente, isin, estado, mensaje from fondos.registro_descarga
                              where estado <> 'ok' and ts > now() - make_interval(hours => %s) order by ts desc limit 50""",
                           (horas,))
