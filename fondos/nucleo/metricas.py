"""Métricas de un fondo sobre su serie semanal en EUR (especificación, sección 5). Sin red ni base de datos.

Las series se alinean por semana ISO (año, semana): un fondo con dato el jueves de una semana festiva y su índice
con dato el viernes caen en la misma semana. Todas las rentabilidades son semanales y se anualizan con 52.
"""
from __future__ import annotations

import bisect
import calendar
import datetime as dt
import math
import re
from statistics import correlation, fmean, median, pstdev, stdev

Semana = tuple[int, int]            # (año ISO, semana ISO)
SerieSemanal = dict[Semana, float]  # valor por semana
SEMANAS_ANO = 52
VENTANAS = {'1a': 1, '3a': 3, '5a': 5, '10a': 10}


# ------------------------------------------------------------------ preparación
def semanal(serie: dict[dt.date, float]) -> SerieSemanal:
    """Último valor de cada semana ISO."""
    out: dict[Semana, tuple[dt.date, float]] = {}
    for f, v in serie.items():
        k = f.isocalendar()[:2]
        if k not in out or f > out[k][0]:
            out[k] = (f, v)
    return {k: v for k, (_, v) in sorted(out.items())}


def lunes_de(s: Semana) -> dt.date:
    return dt.date.fromisocalendar(s[0], s[1], 1)


def a_eur(serie: dict[dt.date, float], por_eur: dict[dt.date, float]) -> dict[dt.date, float]:
    """Pasa una serie en divisa a EUR con el tipo del BCE del día o del último día anterior con tipo."""
    if not por_eur:
        return {}
    fechas = sorted(por_eur)
    out, j = {}, 0
    for f in sorted(serie):
        while j + 1 < len(fechas) and fechas[j + 1] <= f:
            j += 1
        if fechas[j] <= f:
            out[f] = serie[f] / por_eur[fechas[j]]
    return out


def tipo_en(por_eur: dict[dt.date, float], dia: dt.date) -> float:
    """El tipo del BCE de ese día o del último anterior con tipo (el mismo que usa `a_eur`)."""
    while dia not in por_eur:
        dia -= dt.timedelta(days=1)
    return por_eur[dia]


def rendimientos(s: SerieSemanal) -> dict[Semana, float]:
    """Rentabilidad de cada semana frente a la semana anterior con dato (si es la inmediatamente anterior)."""
    ks = list(s)
    out = {}
    for a, b in zip(ks, ks[1:]):
        if (lunes_de(b) - lunes_de(a)).days == 7:
            out[b] = s[b] / s[a] - 1
    return out


def recorte(s: SerieSemanal, desde: Semana) -> SerieSemanal:
    return {k: v for k, v in s.items() if k >= desde}


def semana_hace(ultima: Semana, anos: int) -> Semana:
    return (lunes_de(ultima) - dt.timedelta(weeks=SEMANAS_ANO * anos)).isocalendar()[:2]


def ventana_completa(s: SerieSemanal, ultima: Semana, anos: int) -> SerieSemanal | None:
    """Los últimos `anos` años de la serie, o None si no llega a cubrirlos (con una semana de holgura)."""
    inicio = semana_hace(ultima, anos)
    if not s or min(s) > (lunes_de(inicio) + dt.timedelta(weeks=1)).isocalendar()[:2]:
        return None
    return recorte(s, inicio)


def cubre(ref: SerieSemanal, desde: Semana) -> bool:
    """Si la referencia llega hasta `desde`, con medio año de holgura: si no, las cifras frente a ella serían de otro plazo."""
    return bool(ref) and lunes_de(min(ref)) <= lunes_de(desde) + dt.timedelta(weeks=26)


# ------------------------------------------------------------------ métricas de un fondo
def anualizada(s: SerieSemanal) -> float | None:
    ks = list(s)
    if len(ks) < 2:
        return None
    semanas = (lunes_de(ks[-1]) - lunes_de(ks[0])).days / 7
    return (s[ks[-1]] / s[ks[0]]) ** (SEMANAS_ANO / semanas) - 1 if semanas > 0 else None


def acumulada(s: SerieSemanal) -> float | None:
    ks = list(s)
    return s[ks[-1]] / s[ks[0]] - 1 if len(ks) >= 2 else None


def volatilidad(r: list[float]) -> float | None:
    return pstdev(r) * math.sqrt(SEMANAS_ANO) if len(r) >= 2 else None


def desviacion_bajista(r: list[float]) -> float | None:
    """Raíz de la media de los cuadrados de las semanas negativas, sobre el total de semanas, anualizada."""
    if len(r) < 2:
        return None
    return math.sqrt(sum(min(x, 0) ** 2 for x in r) / len(r)) * math.sqrt(SEMANAS_ANO)


def _peor_caida(s: SerieSemanal, ks: list[Semana]) -> tuple[float, Semana, Semana]:
    """(peor caída desde un máximo previo dentro de `ks`, semana de ese máximo, semana del mínimo)."""
    pico_k = ks[0]
    peor, peor_pico, peor_k = 0.0, ks[0], ks[0]
    for k in ks:
        if s[k] > s[pico_k]:
            pico_k = k
        caida = s[k] / s[pico_k] - 1
        if caida < peor:
            peor, peor_pico, peor_k = caida, pico_k, k
    return peor, peor_pico, peor_k


def _recuperacion(s: SerieSemanal, pico: Semana, fondo: Semana) -> int | None:
    """Semanas desde el máximo hasta volver a él después del mínimo; None = sin recuperar."""
    for k in s:
        if k > fondo and s[k] >= s[pico]:
            return (lunes_de(k) - lunes_de(pico)).days // 7
    return None


def maxima_caida(s: SerieSemanal) -> tuple[float | None, int | None]:
    """(peor caída desde un máximo previo, semanas desde ese máximo hasta superarlo; None = sin recuperar)."""
    if len(s) < 2:
        return None, None
    peor, pico, fondo = _peor_caida(s, list(s))
    return (0.0, 0) if peor == 0 else (peor, _recuperacion(s, pico, fondo))


def regresion(rf: list[float], rb: list[float]) -> tuple[float | None, float | None]:
    """(alfa anualizada, beta) de las rentabilidades del fondo frente a las del índice."""
    if len(rf) < 10:
        return None, None
    mb, mf = fmean(rb), fmean(rf)
    var = sum((x - mb) ** 2 for x in rb)
    if var < 1e-12 * len(rb):  # índice plano (p. ej. un monetario frente al €STR): beta sin sentido
        return None, None
    beta = sum((x - mb) * (y - mf) for x, y in zip(rb, rf)) / var
    return (mf - beta * mb) * SEMANAS_ANO, beta


def captura(rf: list[float], rb: list[float], alcista: bool) -> float | None:
    """Rentabilidad media geométrica del fondo en las semanas en que el índice sube (o baja), entre la del índice, en %."""
    pares = [(f, b) for f, b in zip(rf, rb) if (b > 0 if alcista else b < 0)]
    if len(pares) < 5:
        return None
    gf = math.prod(1 + f for f, _ in pares) ** (1 / len(pares)) - 1
    gb = math.prod(1 + b for _, b in pares) ** (1 / len(pares)) - 1
    return gf / gb * 100 if gb else None


def consistencia(s: SerieSemanal, ref: SerieSemanal, anos: int = 3) -> float | None:
    """% de ventanas rodantes de `anos` años (paso semanal) en que el fondo bate a su referencia.

    Exige al menos 5 años de historia común (dos años de ventanas rodantes); si no, None.
    """
    comunes = [k for k in s if k in ref]
    if len(comunes) < 2:
        return None
    if (lunes_de(comunes[-1]) - lunes_de(comunes[0])).days < 5 * 365:
        return None
    n = anos * SEMANAS_ANO
    gana = total = 0
    for i in range(n, len(comunes)):
        a, b = comunes[i - n], comunes[i]
        total += 1
        gana += (s[b] / s[a]) > (ref[b] / ref[a])
    return gana / total * 100 if total else None


def tasa_semanal(estr: dict[dt.date, float]) -> dict[Semana, float]:
    """€STR diario (% anual) → rentabilidad de cada semana ISO."""
    por_semana: dict[Semana, list[float]] = {}
    for f, v in estr.items():
        por_semana.setdefault(f.isocalendar()[:2], []).append(v)
    return {k: (1 + fmean(vs) / 100) ** (7 / 365) - 1 for k, vs in sorted(por_semana.items())}


def serie_de_rendimientos(r: dict[Semana, float], base: float = 100.0) -> SerieSemanal:
    """Rentabilidades semanales → serie de valor encadenada (para índices combinados o medias)."""
    out, v = {}, base
    for k in sorted(r):
        v *= 1 + r[k]
        out[k] = v
    return out


def media_rendimientos(series: list[dict[Semana, float]], minimo: int = 3) -> dict[Semana, float]:
    """Media simple de varias series de rentabilidades semanales, solo en las semanas con al menos `minimo` fondos."""
    acum: dict[Semana, list[float]] = {}
    for r in series:
        for k, x in r.items():
            acum.setdefault(k, []).append(x)
    return {k: fmean(xs) for k, xs in sorted(acum.items()) if len(xs) >= minimo}


def parte_mes(k: tuple[int, int], hoy: dt.date | None) -> float:
    """Parte transcurrida del mes `k` = (año, mes): 1, salvo el mes en curso de `hoy`."""
    return hoy.day / calendar.monthrange(*k)[1] if hoy and k == (hoy.year, hoy.month) else 1.0


def sin_gastos(r: dict, ter: float | None, periodos: int = SEMANAS_ANO, hoy: dt.date | None = None) -> dict:
    """Rentabilidades de un fondo sustituto con su TER (% anual) devuelto en cada periodo (52 semanas o 12 meses):
    el índice puro, sin las comisiones del fondo que lo replica. Con meses, `hoy`: el que está en curso lleva solo su parte."""
    if not ter:
        return r
    g = (1 + ter / 100) ** (1 / periodos)
    return {k: (1 + x) * g ** parte_mes(k, hoy) - 1 for k, x in r.items()}


def combinar(componentes: list[tuple[dict[Semana, float], float]]) -> dict[Semana, float]:
    """Índice combinado (p. ej. 60/40) rebalanceado cada semana, solo en semanas en que existen todos."""
    if not componentes:
        return {}
    comunes = set.intersection(*(set(r) for r, _ in componentes))
    return {k: sum(r[k] * peso for r, peso in componentes) for k in sorted(comunes)}


def cierres_mes(serie: dict[dt.date, float]) -> dict[tuple[int, int], tuple[dt.date, float]]:
    """Último dato de cada mes: {(año, mes): (fecha, valor)}."""
    out: dict[tuple[int, int], tuple[dt.date, float]] = {}
    for f in sorted(serie):
        out[(f.year, f.month)] = (f, serie[f])
    return out


def es_cierre(f: dt.date) -> bool:
    """¿La fecha está en los últimos días del mes (con margen para festivos)?"""
    siguiente = (f.replace(day=28) + dt.timedelta(days=4)).replace(day=1)
    return (siguiente - f).days <= 7


def mensuales(serie: dict[dt.date, float]) -> dict[tuple[int, int], float]:
    """Rentabilidad de cada mes, de cierre a cierre (solo meses seguidos y cierres de verdad)."""
    cierres = cierres_mes(serie)
    meses = [k for k in sorted(cierres) if es_cierre(cierres[k][0])]
    return {b: cierres[b][1] / cierres[a][1] - 1 for a, b in zip(meses, meses[1:])
            if (b[0] * 12 + b[1]) - (a[0] * 12 + a[1]) == 1}


def mensuales_con_curso(serie: dict[dt.date, float]) -> dict[tuple[int, int], float]:
    """Como `mensuales`, más el mes en curso: del cierre del mes anterior al último dato. Para las referencias de las
    carteras, que necesitan el año en curso (YTD = producto de los meses del año, de cierre de diciembre al último dato)."""
    out = mensuales(serie)
    if not serie:
        return out
    ultima = max(serie)
    k = (ultima.year, ultima.month)
    anterior = (ultima.year - 1, 12) if ultima.month == 1 else (ultima.year, ultima.month - 1)
    cierres = cierres_mes(serie)
    if k not in out and anterior in cierres and es_cierre(cierres[anterior][0]):
        out[k] = serie[ultima] / cierres[anterior][1] - 1
    return out


def tasa_mensual(estr: dict[dt.date, float], hoy: dt.date | None = None) -> dict[tuple[int, int], float]:
    """€STR diario (% anual) → rentabilidad de cada mes; el que está en curso en `hoy`, solo lo transcurrido."""
    por_mes: dict[tuple[int, int], list[float]] = {}
    for f, v in estr.items():
        por_mes.setdefault((f.year, f.month), []).append(v)
    return {k: (1 + fmean(vs) / 100) ** (parte_mes(k, hoy) / 12) - 1 for k, vs in sorted(por_mes.items())}


def metricas_calendario(serie: dict[dt.date, float], hoy: dt.date) -> dict[tuple[str, str], float]:
    """Años naturales (cierre de diciembre a cierre de diciembre) y año en curso, con fechas exactas."""
    out: dict[tuple[str, str], float] = {}
    cierres = cierres_mes(serie)
    dic = {a: fv for (a, mes), fv in cierres.items() if mes == 12 and es_cierre(fv[0])}
    if not serie:
        return out
    ultima = max(serie)
    if ultima.year == hoy.year and (hoy.year - 1) in dic:
        out[('ytd', 'rentabilidad')] = serie[ultima] / dic[hoy.year - 1][1] - 1
    for a in sorted(dic):
        if (a - 1) in dic and a < hoy.year and a >= hoy.year - 10:
            out[(str(a), 'rentabilidad')] = dic[a][1] / dic[a - 1][1] - 1
    return out


def metricas_mensuales(serie: dict[dt.date, float], rf_semanal: dict[Semana, float], hoy: dt.date) -> dict[tuple[str, str], float]:
    """Volatilidad y Sharpe con rentabilidades mensuales, como Morningstar (36, 60 o 120 meses; desviación muestral)."""
    out: dict[tuple[str, str], float] = {}
    cierres = cierres_mes(serie)
    meses = [k for k in sorted(cierres) if es_cierre(cierres[k][0]) and k < (hoy.year, hoy.month)]
    rent: list[tuple[tuple[int, int], float]] = []
    for a, b in zip(meses, meses[1:]):
        consecutivos = (b[0] * 12 + b[1]) - (a[0] * 12 + a[1]) == 1
        if consecutivos:
            rent.append((b, cierres[b][1] / cierres[a][1] - 1))
    rf_meses = {k: ((lu := lunes_de(k)).year, lu.month) for k in rf_semanal}
    for nombre_v, n in (('3a', 3), ('5a', 5), ('10a', 10)):
        tramo = rent[-12 * n:]
        if len(tramo) < 12 * n:
            continue
        (a0, m0), (a1, m1) = tramo[0][0], tramo[-1][0]
        if (a1 * 12 + m1) - (a0 * 12 + m0) != 12 * n - 1:  # algún mes sin dato en medio
            continue
        # tipo sin riesgo: media de las semanas cuyo lunes cae en los meses del tramo
        rf_v = [v for k, v in rf_semanal.items() if (a0, m0) <= rf_meses[k] <= (a1, m1)]
        rf_anual = (1 + fmean(rf_v)) ** SEMANAS_ANO - 1 if rf_v else 0.0
        rs = [r for _, r in tramo]
        vol = stdev(rs) * math.sqrt(12)
        anual = math.prod(1 + r for r in rs) ** (1 / n) - 1
        out[(nombre_v, 'volatilidad_mensual')] = vol
        if vol:
            out[(nombre_v, 'sharpe_mensual')] = (anual - rf_anual) / vol
    return out


def metricas_fondo(s: SerieSemanal, ref: SerieSemanal | None, rf_semanal: dict[Semana, float],
                   hoy: dt.date, fechas: dict[dt.date, float] | None = None) -> dict[tuple[str, str], float]:
    """Todas las métricas de un fondo: {(ventana, nombre): valor}. Lo que no se puede calcular, no aparece.

    `fechas` es la serie con sus fechas reales (semanal + cierres de mes, o diaria): si se da, los años naturales,
    el año en curso y las métricas mensuales salen de ella con fechas exactas.
    """
    out: dict[tuple[str, str], float] = {}
    if len(s) < 2:
        return out
    ultima = list(s)[-1]

    def poner(ventana, nombre, valor):
        if valor is not None and not (isinstance(valor, float) and (math.isnan(valor) or math.isinf(valor))):
            out[(ventana, nombre)] = valor

    if fechas:
        for k, v in metricas_calendario(fechas, hoy).items():
            poner(*k, v)
        for k, v in metricas_mensuales(fechas, rf_semanal, hoy).items():
            poner(*k, v)
    else:
        # sin fechas reales: aproximación por semanas ISO (año en curso y años naturales)
        previos = [k for k in s if k[0] < ultima[0]]
        if previos and ultima[0] == hoy.isocalendar()[0]:
            poner('ytd', 'rentabilidad', s[ultima] / s[previos[-1]] - 1)
        ultimos_por_ano: dict[int, Semana] = {}
        for k in s:
            ultimos_por_ano[k[0]] = k
        anos = sorted(ultimos_por_ano)
        for a, b in zip(anos, anos[1:]):
            if b < ultima[0] and b >= ultima[0] - 10:
                poner(str(b), 'rentabilidad', s[ultimos_por_ano[b]] / s[ultimos_por_ano[a]] - 1)

    for nombre_v, n in VENTANAS.items():
        w = ventana_completa(s, ultima, n)
        if w is None:
            continue
        r = rendimientos(w)
        rs = list(r.values())
        anual = anualizada(w)
        poner(nombre_v, 'rentabilidad', anual)
        poner(nombre_v, 'acumulada', acumulada(w))
        vol = volatilidad(rs)
        poner(nombre_v, 'volatilidad', vol)
        caida, recup = maxima_caida(w)
        poner(nombre_v, 'max_caida', caida)
        if n == 10 and caida is not None:
            poner(nombre_v, 'recuperacion_semanas', recup if recup is not None else -1)  # -1 = sin recuperar
        rf_v = [rf_semanal[k] for k in r if k in rf_semanal]
        rf_anual = (1 + fmean(rf_v)) ** SEMANAS_ANO - 1 if rf_v else 0.0
        if anual is not None and vol:
            poner(nombre_v, 'sharpe', (anual - rf_anual) / vol)
        dd = desviacion_bajista(rs)
        if anual is not None and dd:
            poner(nombre_v, 'sortino', (anual - rf_anual) / dd)

        if ref and cubre(ref, list(w)[0]):
            rref = rendimientos(recorte(ref, list(w)[0]))
            comunes = [k for k in r if k in rref]
            rf_c, rb_c = [r[k] for k in comunes], [rref[k] for k in comunes]
            alfa, beta = regresion(rf_c, rb_c)
            poner(nombre_v, 'alfa', alfa)
            poner(nombre_v, 'beta', beta)
            if beta is not None and pstdev(rf_c) > 0:  # un fondo plano no tiene correlación
                poner(nombre_v, 'r2', correlation(rf_c, rb_c) ** 2 * 100)
            if len(comunes) >= 10:
                difs = [a - b for a, b in zip(rf_c, rb_c)]
                te = pstdev(difs) * math.sqrt(SEMANAS_ANO)
                poner(nombre_v, 'tracking_error', te)
                exceso = (math.prod(1 + x for x in rf_c) ** (SEMANAS_ANO / len(rf_c))
                          - math.prod(1 + x for x in rb_c) ** (SEMANAS_ANO / len(rb_c)))
                poner(nombre_v, 'diferencia_seguimiento', exceso)  # tracking difference: anual del fondo − de la referencia
                if te:
                    poner(nombre_v, 'ratio_informacion', exceso / te)
            poner(nombre_v, 'captura_alcista', captura(rf_c, rb_c, True))
            poner(nombre_v, 'captura_bajista', captura(rf_c, rb_c, False))

    if ref:
        poner('hist', 'consistencia', consistencia(s, ref))
    # rendimiento reciente (últimas 13 semanas, anualizado): el bloque Rentabilidad de los monetarios, que siguen a los tipos
    ks = list(s)
    if len(ks) >= 14:
        poner('13s', 'rentabilidad', (s[ultima] / s[ks[-14]]) ** (SEMANAS_ANO / 13) - 1)
    return out


# ------------------------------------------------------------------ monetarios
def meses_antes(f: dt.date, n: int) -> dt.date:
    """El mismo día n meses naturales antes (el último del mes si ese día no existe)."""
    a, mes = divmod(f.year * 12 + f.month - 1 - n, 12)
    mes += 1
    return dt.date(a, mes, min(f.day, calendar.monthrange(a, mes)[1]))


def rendimiento_reciente(categoria: str | None) -> bool:
    """Si la categoría lleva el rendimiento reciente de `metricas_monetario`: monetarios y renta fija a corto y ultracorto."""
    return bool(re.search(r'money market|short[- ]term', categoria or '', re.I))


DIVISA_CLARA = 0.7  # en su divisa se mueve bastante menos que en euros: monetarios 0–0,30 y renta fija a corto hasta 0,61; las carteras globales sin cubrir, desde 0,82


def divisa_de_riesgo(diaria: dict[dt.date, float], divisa: str | None, categoria: str | None, tipos: dict[str, dict[dt.date, float]]) -> str:
    """La divisa que mueve de verdad un monetario o un fondo de renta fija a corto: aquella en la que su serie (en euros)
    oscila claramente menos de una semana a otra. Ni la divisa de la clase ni la categoría bastan: hay clases en euros sin
    cubrir y clases en euros cubiertas dentro de categorías en dólares. La mediana no se entera de los repartos."""
    propia = 'GBP' if divisa == 'GBX' else divisa or 'EUR'
    de_categoria = [d for d in tipos if re.search(rf'\b{d}\b', categoria or '')]
    fechas = list({f.isocalendar()[:2]: f for f in sorted(diaria)}.values())  # el último día de cada semana
    if len(fechas) < 10:
        return propia if propia in tipos else 'EUR'

    def oscila(d: str) -> float:
        s = [diaria[f] * (tipo_en(tipos[d], f) if d != 'EUR' else 1) for f in fechas]
        return median(abs(math.log(b / a)) for a, b in zip(s, s[1:]))

    # shortcut: solo la de la clase, la de la categoría y el dólar; si sale una clase en euros de otra divisa sin categoría propia, añadirla
    otras = {d: oscila(d) for d in dict.fromkeys([propia, *de_categoria, 'USD']) if d in tipos and min(tipos[d]) <= fechas[0]}
    mejor = min(otras, key=otras.get, default=None)
    return mejor if mejor and otras[mejor] < DIVISA_CLARA * oscila('EUR') else 'EUR'


def metricas_monetario(diaria: dict[dt.date, float], estr: dict[dt.date, float],
                       por_eur: dict[dt.date, float] | None = None) -> dict[tuple[str, str], float]:
    """Rendimiento reciente de un monetario con la serie diaria en euros: rentabilidad anualizada a 1, 2 y 3 meses
    ((final / inicial) ** (12 / N) − 1), su diferencial con el €STR medio de la ventana y los
    meses naturales negativos de los últimos 12. Cada ventana empieza el mismo día N meses antes o el último anterior.
    Con riesgo de divisa (`por_eur`, los tipos de `divisa_de_riesgo`), la rentabilidad es la de su moneda, no hay diferencial
    con el €STR y lo que sumó o restó el cambio va aparte, sin anualizar (`cambio`, también a un año, con las mismas
    semanas que la rentabilidad a 1 año): anualizar tres meses de dólar daría cifras irreales."""
    out: dict[tuple[str, str], float] = {}
    if len(diaria) < 2:
        return out
    fechas = sorted(diaria)
    ultima = fechas[-1]
    for n in (1, 2, 3):
        inicio = meses_antes(ultima, n)
        previas = [f for f in fechas if f <= inicio]
        if not previas or (inicio - previas[-1]).days > 7:  # sin dato cerca del inicio: no hay ventana
            continue
        f0 = previas[-1]
        cambio = tipo_en(por_eur, f0) / tipo_en(por_eur, ultima) if por_eur else 1
        r = (diaria[ultima] / diaria[f0] / cambio) ** (12 / n) - 1
        out[(f'{n}m', 'rentabilidad')] = r
        if por_eur:
            out[(f'{n}m', 'cambio')] = cambio - 1
            continue
        tipos = [v for f, v in estr.items() if f0 < f <= ultima]
        if tipos:
            out[(f'{n}m', 'diferencial_estr')] = r - fmean(tipos) / 100
    if por_eur:
        inicio = lunes_de(semana_hace(ultima.isocalendar()[:2], 1))
        semana = [f for f in fechas if inicio <= f < inicio + dt.timedelta(weeks=1)]
        if semana:
            out[('1a', 'cambio')] = tipo_en(por_eur, semana[-1]) / tipo_en(por_eur, ultima) - 1
    cierres = cierres_mes(diaria)
    meses = [k for k in sorted(cierres) if k < (ultima.year, ultima.month)][-13:]
    if len(meses) == 13 and (meses[-1][0] * 12 + meses[-1][1]) - (meses[0][0] * 12 + meses[0][1]) == 12:
        out[('12m', 'meses_negativos')] = float(sum(cierres[b][1] < cierres[a][1] for a, b in zip(meses, meses[1:])))
    return out


# ------------------------------------------------------------------ flujos de patrimonio
def metricas_flujos(patrimonio: dict[dt.date, float], valores: dict[dt.date, float], hoy: dt.date) -> dict[tuple[str, str], float]:
    """Flujo neto a 3 y 12 meses: lo que cambia el patrimonio del fondo menos lo que explica su rentabilidad, en millones
    de euros (`flujo`) y en tanto por uno del patrimonio de partida (`flujo_pct`). El patrimonio se guarda solo cuando
    cambia, así que entre dos datos se da por igual; la ventana exige un dato en su inicio o antes."""
    fechas, dias = sorted(patrimonio), sorted(valores)

    def valor_en(f):
        i = bisect.bisect_right(dias, f)
        return valores[dias[i - 1]] if i else None

    out: dict[tuple[str, str], float] = {}
    for ventana, meses in (('3m', 3), ('1a', 12)):
        antes = [f for f in fechas if f <= meses_antes(hoy, meses)]
        if not antes:
            continue
        puntos = [antes[-1]] + [f for f in fechas if f > antes[-1]]
        precios = [valor_en(f) for f in puntos]
        if None in precios or not patrimonio[puntos[0]]:
            continue
        flujo = sum(patrimonio[b] - patrimonio[a] * vb / va for a, b, va, vb in zip(puntos, puntos[1:], precios, precios[1:]))
        out[(ventana, 'flujo')] = flujo
        out[(ventana, 'flujo_pct')] = flujo / patrimonio[puntos[0]]
    return out


# ------------------------------------------------------------------ percentiles
# Dónde menos es mejor: el percentil se invierte. La beta no lleva percentil (ni mejor ni peor).
MENOS_ES_MEJOR = {'ter', 'volatilidad', 'volatilidad_mensual', 'tracking_error', 'captura_bajista', 'recuperacion_semanas',
                  'meses_negativos'}
SIN_PERCENTIL = {'beta', 'acumulada', 'cambio', 'r2', 'flujo', 'flujo_pct'}


def percentiles(valores: dict[str, float], nombre: str) -> dict[str, float]:
    """{isin: valor} de una métrica en una categoría → {isin: percentil 0–100, 100 = mejor}.

    max_caida es negativa (−0,10 es mejor que −0,30), así que «más es mejor» ya la ordena bien.
    Una recuperación «sin recuperar» (−1) cuenta como la peor.
    """
    if nombre in SIN_PERCENTIL or len(valores) < 2:
        return {}
    def clave(v):
        if nombre == 'recuperacion_semanas' and v < 0:
            return math.inf
        return v
    orden = sorted(valores, key=lambda i: clave(valores[i]), reverse=nombre in MENOS_ES_MEJOR)
    n = len(orden)
    out, i = {}, 0
    while i < n:  # empates: mismo percentil (el medio de su tramo)
        j = i
        while j + 1 < n and clave(valores[orden[j + 1]]) == clave(valores[orden[i]]):
            j += 1
        p = ((i + j) / 2) / (n - 1) * 100
        for k in orden[i:j + 1]:
            out[k] = round(p, 1)
        i = j + 1
    return out



# ------------------------------------------------------------------ diversificación (bloque del screener)
def correlacion_media(r: dict[Semana, float], cartera: list[dict[Semana, float]], semanas: int = 3 * SEMANAS_ANO,
                      minimo: int = SEMANAS_ANO) -> float | None:
    """Correlación media de las rentabilidades semanales de un fondo con las de cada fondo de una cartera, en las
    últimas `semanas` comunes (al menos `minimo`). Los fondos de la cartera sin historia común no cuentan."""
    cs = []
    for otro in cartera:
        comunes = sorted(k for k in r if k in otro)[-semanas:]
        if len(comunes) < minimo:
            continue
        a, b = [r[k] for k in comunes], [otro[k] for k in comunes]
        if pstdev(a) > 0 and pstdev(b) > 0:
            cs.append(correlation(a, b))
    return fmean(cs) if cs else None


def correlacion(a: list[float], b: list[float]) -> float | None:
    return correlation(a, b) if len(a) >= 2 and pstdev(a) > 0 and pstdev(b) > 0 else None


def resumen_riesgo(r: list[float], rf: list[float]) -> tuple[float, float, float, float] | None:
    """(Sharpe, rentabilidad anual, volatilidad, peor caída) de unas rentabilidades semanales seguidas, con las mismas
    fórmulas que `metricas_fondo`; None si no se mueven."""
    vol = volatilidad(r)
    if not vol or vol < 1e-9:
        return None
    valor = pico = 1.0
    caida = 0.0
    for x in r:
        valor *= 1 + x
        pico = max(pico, valor)
        caida = min(caida, valor / pico - 1)
    anual = valor ** (SEMANAS_ANO / len(r)) - 1
    rf_anual = (1 + fmean(rf)) ** SEMANAS_ANO - 1 if rf else 0.0
    return (anual - rf_anual) / vol, anual, vol, caida


def resultado_posterior(s: SerieSemanal, ref: SerieSemanal | None, desde: Semana, semanas: int) -> tuple[float, float] | None:
    """(exceso sobre la referencia, caída máxima) desde el cierre de la semana `desde` y durante `semanas`: acumulado hasta un
    año y anual si son más. Inicio y final, en la misma semana para los dos, a dos semanas como mucho; si no, None."""
    ini, fin = lunes_de(desde), lunes_de(desde) + dt.timedelta(weeks=semanas)
    comunes = [k for k in s if ref and k in ref and ini <= lunes_de(k) <= fin]
    if not comunes or (lunes_de(comunes[0]) - ini).days > 14 or (fin - lunes_de(comunes[-1])).days > 14:
        return None
    a, b = comunes[0], comunes[-1]
    # shortcut: si al sustituto del índice le falta una semana, su serie encadenada se salta esa rentabilidad (1 de 28, hasta 2025)
    anual = SEMANAS_ANO / semanas if semanas > SEMANAS_ANO else 1
    caida = maxima_caida({k: v for k, v in s.items() if a <= k <= b})[0]
    return (s[b] / s[a]) ** anual - (ref[b] / ref[a]) ** anual, caida or 0.0


# ------------------------------------------------------------------ nota del screener
# Pesos por defecto sin Diversificación (que depende de la cartera elegida): la nota de nota_semanal y de las señales.
# Elegidos con `python -m fondos analisis` (noviembre de 2026): el coste es lo que mejor se repite y la protección
# predice las caídas; antes, 25/20/20/15/10.
PESOS_NOTA = {'riesgo': 20, 'consistencia': 10, 'coste': 40, 'proteccion': 20, 'rentabilidad': 10, 'tir': 0}
# Pesos por tipo de activo (como TIPOS y tipoActivo en web/src/calculo/nota.ts). De momento todos iguales: la validación
# fuera de muestra (`analisis`, noviembre de 2026) no encontró un reparto mejor que aguante en renta fija y mixtos, y la
# renta variable se queda como está.
# Los indexados, sea cual sea su tipo, tienen sus pesos: casi todo es seguir bien al índice y costar poco (validado con
# `analisis`, sección «Bloques propios»: mejor rentabilidad y Sharpe futuros que con los pesos generales).
TIPOS = ('renta variable', 'renta fija', 'mixto', 'monetario', 'otros')
PESOS_TIPO = {t: PESOS_NOTA for t in TIPOS} | {
    'indexados': {'riesgo': 0, 'consistencia': 60, 'coste': 30, 'proteccion': 10, 'rentabilidad': 0, 'tir': 0}}


def grupo_pesos(categoria: str | None, indexada: bool) -> str:
    """Qué pesos usa un fondo: 'indexados' si lo es; si no, su tipo de activo."""
    return 'indexados' if indexada else tipo_activo(categoria)


def tipo_activo(categoria: str | None) -> str:
    """Tipo de activo por el nombre de la categoría de Morningstar (Equity, Bond, Allocation, Money Market…)."""
    c = categoria or ''
    if re.search('allocation', c, re.I):  # antes que equity: «GBP Allocation 80%+ Equity»
        return 'mixto'
    if re.search('equity', c, re.I):
        return 'renta variable'
    if re.search('bond|fixed|debt|credit', c, re.I):
        return 'renta fija'
    if re.search('money market', c, re.I):
        return 'monetario'
    return 'otros'


def papel(categoria: str | None) -> str:
    """Papel de un fondo en la cartera, para buscarle sustituto: su tipo de activo, con los neutrales a mercado y los
    long/short aparte, que Morningstar llama «Equity» o «Credit» y se mueven de otra forma (`papel` en nota.ts)."""
    return 'neutral' if re.search('market neutral|long/short', categoria or '', re.I) else tipo_activo(categoria)


def nota(pct: dict[tuple[str, str], float], indexada: bool, pesos: dict[str, float] = PESOS_NOTA, tipo: str | None = None
         ) -> tuple[float, bool] | None:
    """Percentiles de un fondo {(ventana, nombre): percentil} → (nota 0–100, solo con 3A), o None sin 3 años.

    Cada bloque promedia los percentiles de sus métricas; la nota es la media ponderada de los bloques con datos
    (el peso de un bloque sin datos se reparte entre los demás). Con menos de 5 años, las métricas de 5A pasan a 3A
    y no hay consistencia: los activos usan solo el ratio de información a 3A.
    """
    b = bloques_nota(pct, indexada, tipo=tipo)
    if b is None:
        return None
    n = ponderar(b[0], pesos)
    return None if n is None else (n, b[1])


def bloques_nota(pct: dict[tuple[str, str], float], indexada: bool, ventana: str | None = None, tipo: str | None = None,
                 propios: bool = True) -> tuple[dict[str, float], bool] | None:
    """Percentil de cada bloque de la nota (solo los que tienen datos) y si va con 3A por no tener 5; None sin 3 años.

    `ventana` ('1a', '3a', '5a' o '10a') obliga a usar ese plazo (el selector del screener y el análisis); None si el
    fondo no lo tiene.
    En 5 y 10 años, la consistencia es la histórica más el ratio de información a 3; en 1 y 3, el ratio de ese plazo.
    Bloques propios: en los indexados, Consistencia es el seguimiento del índice (tracking difference y tracking error);
    en los monetarios (`tipo`), Rentabilidad es la de las últimas 13 semanas; en renta fija, TIR es la TIR neta de
    gastos (solo en las categorías donde la publican casi todos, ver calculo.py). `propios=False`: sin ellos (el análisis
    compara las dos formas)."""
    if not propios:
        tipo = None
    v = ventana or ('5a' if ('5a', 'rentabilidad') in pct else '3a' if ('3a', 'rentabilidad') in pct else None)
    if v is None or (v, 'rentabilidad') not in pct:
        return None
    largo = v in ('5a', '10a')

    def media(*claves):
        xs = [pct[k] for k in claves if k in pct]
        return fmean(xs) if xs else None

    if indexada:
        consistencia_ = media(*([(v, 'diferencia_seguimiento')] if propios else []), (v, 'tracking_error'))
    else:
        consistencia_ = media(*([('hist', 'consistencia')] if largo else []), ('3a' if largo else v, 'ratio_informacion'))
    bloques = {'riesgo': media((v, 'sharpe'), (v, 'sortino')), 'consistencia': consistencia_,
               'coste': media(('hoy', 'ter')), 'proteccion': media((v, 'max_caida'), (v, 'captura_bajista')),
               'rentabilidad': media(('13s', 'rentabilidad')) if tipo == 'monetario' else media((v, 'rentabilidad')),
               'tir': media(('hoy', 'tir_neta')) if tipo == 'renta fija' else None}
    return {b: x for b, x in bloques.items() if x is not None}, ventana is None and v == '3a'


def ponderar(bloques: dict[str, float], pesos: dict[str, float]) -> float | None:
    """Media ponderada de los bloques con datos: el peso de un bloque sin datos se reparte entre los demás."""
    con = {b: x for b, x in bloques.items() if pesos.get(b)}
    total = sum(pesos[b] for b in con)
    return sum(pesos[b] * x for b, x in con.items()) / total if total else None


# ------------------------------------------------------------------ nota nueva (en validación)
# Especificación, pestaña «Puntuación: opciones», «La nota nueva». Lo que mide frente al índice (Rentabilidad,
# Consistencia, Protección y la mitad relativa de Riesgo) se pasa a percentil en el tipo de activo; Sharpe y Sortino, en
# la categoría, suavizados hacia el tipo si la categoría tiene pocos fondos; coste, gestor y tamaño, con escalas fijas.
# Solo fondos activos que no son monetarios: indexados y monetarios siguen con `bloques_nota`.
# Pesos elegidos con `analisis` (25-11-2026): el coste es lo que más se repite y la protección baja la caída posterior;
# rentabilidad y riesgo pasados no predicen, se quedan con poco peso como criterio.
PESOS_NOTA_NUEVA = {'coste': 45, 'proteccion': 20, 'consistencia': 15, 'riesgo': 5, 'rentabilidad': 5,
                    'gestor': 5, 'tamano': 5, 'tir': 0}
TOPE_TER = {'renta variable': 2.0, 'otros': 2.0, 'mixto': 1.5, 'renta fija': 1.0, 'monetario': 0.5}  # % con nota 0
# Pesos por defecto de cada grupo con la nota nueva (como PESOS_TIPO_DEFECTO en web/src/calculo/nota.ts): los activos,
# la nueva; monetarios e indexados, la suya de siempre. PESOS_TIPO se queda como la nota anterior (la compara `analisis`).
# La nota mide solo cómo lo hace el fondo: Coste pesa 0 (diciembre de 2026) y el TER se mira aparte; el resto conserva
# sus proporciones (`ponderar` reparte).
PESOS_GRUPO = {g: p | {'coste': 0} for g, p in ({t: PESOS_NOTA_NUEVA for t in ('renta variable', 'renta fija', 'mixto', 'otros')} | {
    'monetario': PESOS_NOTA, 'indexados': PESOS_TIPO['indexados']}).items()}
PLAZOS_NOTA = ('1a', '3a', '5a', '10a')  # el selector de plazo del screener
BLOQUES_DE_PLAZO = {'riesgo', 'consistencia', 'proteccion', 'rentabilidad'}  # los demás no dependen del plazo
CATEGORIA_LLENA = 10  # con menos fondos, el percentil de la categoría se mezcla con el del tipo de activo
MENOS_ES_MEJOR.add('volatilidad_relativa')


def metricas_relativas(s: SerieSemanal, ref: SerieSemanal) -> dict[tuple[str, str], float]:
    """Frente a la referencia, en cada plazo completo: caída máxima del fondo − la de la referencia en las mismas
    semanas (positiva = cayó menos) y volatilidad del fondo / la de la referencia."""
    out = {}
    if len(s) < 2:
        return out
    ultima = list(s)[-1]
    for nombre_v, n in VENTANAS.items():
        w = ventana_completa(s, ultima, n)
        if w is None:
            continue
        wr = {k: ref[k] for k in w if k in ref}
        if len(wr) < 10 or not cubre(ref, list(w)[0]):
            continue
        w = {k: w[k] for k in wr}
        cf, cr = maxima_caida(w)[0], maxima_caida(wr)[0]
        if cf is not None and cr is not None:
            out[(nombre_v, 'caida_relativa')] = cf - cr
        vf, vr = volatilidad(list(rendimientos(w).values())), volatilidad(list(rendimientos(wr).values()))
        if vf is not None and vr:
            out[(nombre_v, 'volatilidad_relativa')] = vf / vr
    return out


def escala(x: float, cero: float, cien: float) -> float:
    """x pasado a 0–100 en línea recta entre `cero` y `cien` (vale al revés: cero > cien), recortado a 0–100."""
    return max(0.0, min(100.0, (x - cero) / (cien - cero) * 100))


def bloque_coste(ter: float, tipo: str) -> float:
    """TER (%) a 0–100: 0 % = 100 y el tope de su tipo de activo = 0."""
    return escala(ter, TOPE_TER.get(tipo, 2.0), 0.0)


def bloque_gestor(anos: float | None) -> float | None:
    """Años que lleva en el fondo el gestor más veterano del equipo a 0–100: 1 o menos = 0, 5 o más = 100. Sin fecha, sin bloque."""
    return None if anos is None else escala(anos, 1, 5)


def bloque_tamano(patrimonio_meur: float | None, flujo_pct: float | None) -> float | None:
    """Media de dos tramos: patrimonio 20 M€ = 0 y 200 M€ = 100; flujos a 1 año (tanto por uno) −40 % = 0 y −10 % = 100."""
    xs = ([escala(patrimonio_meur, 20, 200)] if patrimonio_meur is not None else []) + \
         ([escala(flujo_pct, -0.40, -0.10)] if flujo_pct is not None else [])
    return fmean(xs) if xs else None


def suavizar(p_cat: float | None, p_tipo: float | None, n_cat: int) -> float | None:
    """Percentil en la categoría mezclado con el del tipo de activo cuando la categoría tiene menos de CATEGORIA_LLENA
    fondos: con n fondos, n/10 del de la categoría."""
    if p_cat is None or p_tipo is None:
        return p_cat if p_tipo is None else p_tipo
    w = min(n_cat, CATEGORIA_LLENA) / CATEGORIA_LLENA
    return w * p_cat + (1 - w) * p_tipo


def bloques_nota_nueva(pct_cat: dict[tuple[str, str], float], pct_tipo: dict[tuple[str, str], float], n_cat: int,
                       tipo: str, ter: float | None, gestor_anos: float | None = None,
                       patrimonio_meur: float | None = None, flujo_pct: float | None = None,
                       ventana: str | None = None) -> tuple[dict[str, float], bool] | None:
    """Bloques 0–100 de la nota nueva de un fondo activo y si va con 3A por no tener 5; None sin 3 años o sin referencia
    (sin exceso sobre el índice no se puede puntuar). `pct_cat` y `pct_tipo`: percentiles en su categoría y en su tipo
    de activo, {(ventana, nombre): percentil}."""
    v = ventana or ('5a' if ('5a', 'diferencia_seguimiento') in pct_tipo else '3a')
    if (v, 'diferencia_seguimiento') not in pct_tipo:
        return None
    largo = v in ('5a', '10a')

    def media(*xs):
        xs = [x for x in xs if x is not None]
        return fmean(xs) if xs else None

    t = pct_tipo.get
    riesgo_abs = suavizar(media(pct_cat.get((v, 'sharpe')), pct_cat.get((v, 'sortino'))),
                          media(t((v, 'sharpe')), t((v, 'sortino'))), n_cat)
    bloques = {
        'coste': bloque_coste(ter, tipo) if ter is not None else None,
        'proteccion': media(t((v, 'captura_bajista')), t((v, 'caida_relativa'))),
        'riesgo': media(riesgo_abs, t((v, 'volatilidad_relativa'))),
        'consistencia': media(t(('hist', 'consistencia')) if largo else None, t(('3a' if largo else v, 'ratio_informacion'))),
        'rentabilidad': t((v, 'diferencia_seguimiento')),
        'gestor': bloque_gestor(gestor_anos),
        'tamano': bloque_tamano(patrimonio_meur, flujo_pct),
        'tir': pct_cat.get(('hoy', 'tir_neta')) if tipo == 'renta fija' else None,
    }
    return {b: x for b, x in bloques.items() if x is not None}, ventana is None and v == '3a'
