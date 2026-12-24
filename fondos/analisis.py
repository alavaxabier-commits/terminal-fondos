"""Análisis de los pesos de la nota (se lanza a mano, no escribe nada): ¿qué bloque predice mejor cómo le irá al fondo
frente a su categoría después?

Para cada corte semestral pasado se calcula todo como si fuera ese día (lo mismo que hace `notas`): los bloques de la
nota con lo que se sabía entonces y, 1 y 3 años después, la rentabilidad, el Sharpe y la caída máxima de esos años. Con eso:
- correlación entre el percentil del bloque (o la nota de un reparto) y el percentil del resultado futuro;
- «top 20 %»: si se elige el 20 % mejor de cada categoría, en qué percentil acaba de media (50 = azar).

Sesgos que hay que tener presentes: solo hay fondos vivos y grandes hoy (supervivencia), el TER y la categoría son los
de hoy y los cortes se solapan (los resultados de 3 años de dos cortes seguidos comparten dos años y medio).
"""
from __future__ import annotations

import datetime as dt
import math
from collections import defaultdict
from statistics import correlation, fmean, median

from .calculo import calcular, notas_nuevas, orden_clase, percentiles_categoria, percentiles_nota
from .nucleo import metricas as m

HORIZONTES = (1, 3)
RESULTADOS = ('rentabilidad', 'sharpe', 'max_caida')  # caída: percentil alto = cayó menos
BLOQUES = ('riesgo', 'consistencia', 'coste', 'proteccion', 'rentabilidad')
# Un reparto es {bloque: peso} o, por tipo de activo, {tipo: {bloque: peso}} (lo que no tenga tipo usa el actual).
REPARTOS = {
    'anterior': {'riesgo': 25, 'consistencia': 20, 'coste': 20, 'proteccion': 15, 'rentabilidad': 10},
    'actual': m.PESOS_NOTA,  # el antiguo «más coste»
    'por tipo': {  # salido de la primera pasada: hay que leerlo con cuidado (mismos datos con los que se eligió)
        'renta variable': {'riesgo': 15, 'consistencia': 0, 'coste': 60, 'proteccion': 15, 'rentabilidad': 10},
        'renta fija': {'riesgo': 30, 'consistencia': 20, 'coste': 30, 'proteccion': 0, 'rentabilidad': 20},
        'mixto': {'riesgo': 20, 'consistencia': 20, 'coste': 40, 'proteccion': 10, 'rentabilidad': 10},
    },
    # La propuesta inicial de Fable (pesos de experto) con los bloques que hay hoy: lo que aún no existe (TIR, estructura,
    # tracking difference) se queda fuera y su peso se reparte. Alfa/ratio de información y % de ventanas que baten al
    # índice caen los dos en Consistencia.
    'fable': {
        'renta variable': {'riesgo': 0, 'consistencia': 45, 'coste': 25, 'proteccion': 20, 'rentabilidad': 0},
        'renta fija': {'riesgo': 0, 'consistencia': 15, 'coste': 30, 'proteccion': 20, 'rentabilidad': 0},
        'mixto': {'riesgo': 25, 'consistencia': 15, 'coste': 25, 'proteccion': 35, 'rentabilidad': 0},
    },
}
TIPOS = ('renta variable', 'renta fija', 'mixto')
NOMBRE = {'rentabilidad': 'Rentabilidad', 'sharpe': 'Sharpe', 'max_caida': 'Caída máxima (percentil alto = cayó menos)'}
VENTANAS = ('1a', '3a', '5a')  # plazos de la nota que se comparan (10 años: aún no hay historia para probarlo)
MIN_CATEGORIA = 5  # fondos de la categoría en la muestra para que cuente


def tipo(categoria: str | None) -> str:
    """Tipo de activo de la categoría (el de la nota)."""
    return m.tipo_activo(categoria)


def cortes(desde: dt.date, hasta: dt.date) -> list[dt.date]:
    """Fines de junio y de diciembre entre las dos fechas."""
    out = []
    for a in range(desde.year, hasta.year + 1):
        out += [d for d in (dt.date(a, 6, 30), dt.date(a, 12, 31)) if desde <= d <= hasta]
    return out


def recortar(datos: dict, corte: dt.date) -> dict:
    """Los datos como si fuera `corte`: precios hasta ese día y sin la TIR, el patrimonio ni los gestores de hoy."""
    return {**{k: v for k, v in datos.items() if k not in ('diarios', 'patrimonio')}, 'carteras': {},
            'fondos': {i: {**f, 'tir': None, 'patrimonio_meur': None, 'gestor_anos': None} for i, f in datos['fondos'].items()},
            'valores': {i: {d: v for d, v in s.items() if d <= corte} for i, s in datos['valores'].items()}}


def foto(datos: dict, corte: dt.date) -> dict[str, dict]:
    """Todo calculado como si fuera `corte`: {isin: {'bloques': {...}, 'valores': {(ventana, nombre): valor}}}."""
    recortados = recortar(datos, corte)
    filas = calcular(recortados, corte)[0]
    valores: dict[str, dict] = defaultdict(dict)
    todos: dict[str, dict] = defaultdict(dict)
    for isin, ventana, nombre, valor, p in filas:
        todos[isin][(ventana, nombre)] = valor
        if nombre in RESULTADOS + ('diferencia_seguimiento',) and ventana in ('1a', '3a'):
            valores[isin][(ventana, nombre)] = valor
    # nota nueva sin gestor ni patrimonio: no hay historia de ninguno de los dos antes de noviembre de 2026
    # percentiles como los de la nota de verdad (activos e indexados por separado), no los que se enseñan
    pct = percentiles_nota({i: {k: v for k, v in r.items() if not k[0].startswith('nota')}
                            for i, r in todos.items()}, recortados['fondos'])
    nuevas = notas_nuevas(todos, recortados['fondos'], pct)
    out = {}
    for isin in set(pct) | set(valores):
        indexada = datos['fondos'][isin].get('gestion') == 'indexada'
        t = tipo(datos['fondos'][isin].get('categoria'))
        b = m.bloques_nota(pct.get(isin, {}), indexada, tipo=t)  # la nota de verdad
        sin = m.bloques_nota(pct.get(isin, {}), indexada, tipo=t, propios=False)
        por_plazo = {v: x[0] for v in VENTANAS if (x := m.bloques_nota(pct.get(isin, {}), indexada, v, t))}
        out[isin] = {'bloques': b[0] if b else {}, 'sin_propios': sin[0] if sin else {}, 'indexada': indexada,
                     'nueva': nuevas[isin][0] if isin in nuevas else None,
                     'bloques_nueva': nuevas[isin][2] if isin in nuevas else {},
                     'pct': pct.get(isin, {}),
                     'valores': valores.get(isin, {}),
                     'ventanas': por_plazo if len(por_plazo) == len(VENTANAS) else {}}  # solo con todos: misma muestra
    return out


def puntuaciones(bloques: dict[str, float], tipo_: str, ventanas: dict[str, dict] | None = None) -> dict[str, float]:
    """Lo que se evalúa de un fondo: cada bloque solo, la nota de cada reparto y, si tiene todos los plazos, la nota
    actual con cada plazo y con la media de varios."""
    out = {f'bloque {b}': x for b, x in bloques.items()}
    for nombre, pesos in REPARTOS.items():
        if set(pesos) & set(TIPOS):
            pesos = pesos.get(tipo_, m.PESOS_NOTA)
        n = m.ponderar(bloques, pesos)
        if n is not None:
            out[nombre] = n
    notas = {v: m.ponderar(b, m.PESOS_NOTA) for v, b in (ventanas or {}).items()}
    if notas and None not in notas.values():
        out |= {f'plazo {v}': n for v, n in notas.items()}
        out['plazo 3a+5a'] = (notas['3a'] + notas['5a']) / 2
        out['plazo 1a+3a+5a'] = fmean(notas.values())
    return out


def muestra(antes: dict[str, dict], despues: dict[str, dict], fondos: dict[str, dict], horizonte: int,
            resultado: str) -> dict[str, list[tuple[str, float]]]:
    """{categoría: [(isin, percentil futuro)]} de un corte: una clase por fondo (`orden_clase`) con nota en el corte y
    resultado `horizonte` años después, pasado a percentil dentro de su categoría y solo entre esa muestra; solo las
    categorías con al menos MIN_CATEGORIA fondos."""
    clave = (f'{horizonte}a', resultado)
    elegida: dict[str, str] = {}
    for isin in sorted(antes, key=orden_clase(fondos)):
        f = fondos[isin]
        if f.get('en_universo') and f.get('categoria') and antes[isin]['bloques'] and clave in despues.get(isin, {}).get('valores', {}):
            elegida.setdefault(f.get('fund_id') or isin, isin)
    futuro = percentiles_categoria({i: {clave: despues[i]['valores'][clave]} for i in elegida.values()}, fondos)
    por_cat: dict[str, list[tuple[str, float]]] = defaultdict(list)
    for i in sorted(elegida.values()):
        if clave in futuro.get(i, {}):
            por_cat[fondos[i]['categoria']].append((i, futuro[i][clave]))
    return {c: xs for c, xs in por_cat.items() if len(xs) >= MIN_CATEGORIA}


def evaluar(antes: dict[str, dict], despues: dict[str, dict], fondos: dict[str, dict], horizonte: int,
            resultado: str) -> dict[tuple[str, str], tuple[float | None, float | None, int]]:
    """{(puntuación, tipo o 'todos'): (correlación, percentil medio futuro del top 20 %, fondos)} de un corte (muestra:
    la de `muestra`)."""
    pares: dict[tuple[str, str], list[tuple[float, float]]] = defaultdict(list)
    top: dict[tuple[str, str], list[float]] = defaultdict(list)
    for cat, xs in muestra(antes, despues, fondos, horizonte, resultado).items():
        t = tipo(cat)
        futuro = dict(xs)
        punt = {i: puntuaciones(antes[i]['bloques'], t, antes[i].get('ventanas')) for i in futuro}
        for nombre in {k for p in punt.values() for k in p}:
            con = [(punt[i][nombre], futuro[i]) for i in futuro if nombre in punt[i]]
            if len(con) < MIN_CATEGORIA:
                continue
            con.sort(key=lambda x: -x[0])
            mejores = [y for _, y in con[:math.ceil(len(con) / 5)]]
            for g in ('todos', t):
                pares[(nombre, g)] += con
                top[(nombre, g)] += mejores
    out = {}
    for k, xs in pares.items():
        a, b = [x for x, _ in xs], [y for _, y in xs]
        c = correlation(a, b) if len(xs) > 2 and len(set(a)) > 1 and len(set(b)) > 1 else None
        out[k] = (c, fmean(top[k]), len(xs))
    return out


def informe(resultados: dict[tuple[dt.date, int, str], dict]) -> str:
    """Tablas en markdown: por horizonte y resultado, una fila por puntuación con la media de los cortes."""
    lineas = ['## Análisis de los pesos de la nota', '',
              'Correlación: entre la puntuación del fondo en el corte y su percentil futuro en la categoría (0 = nada). '
              'Top 20 %: percentil futuro medio del 20 % mejor de cada categoría según esa puntuación (50 = azar). '
              'A favor: cortes en los que el top 20 % acaba por encima de 50. '
              'Las filas «plazo» usan los pesos actuales con métricas de ese plazo y solo los fondos con 5 años o más.', '']
    for h in HORIZONTES:
        for r in RESULTADOS:
            cs = sorted(c for (c, hh, rr) in resultados if hh == h and rr == r)
            if not cs:
                continue
            res = [resultados[(c, h, r)] for c in cs]
            nombres = sorted({k[0] for x in res for k in x}, key=lambda n: (n.startswith('plazo'), not n.startswith('bloque'), n))
            lineas += [f'### {NOMBRE[r]} a {h} año{"s" if h > 1 else ""} · {len(cs)} cortes ({cs[0]} a {cs[-1]})', '',
                       '| Puntuación | Correlación | Top 20 % | A favor | ' + ' | '.join(f'Top 20 % {t}' for t in TIPOS) + ' | Fondos/corte |',
                       '|---|---:|---:|---:|' + '---:|' * len(TIPOS) + '---:|']
            for n in nombres:
                def col(g, i):
                    xs = [x[(n, g)][i] for x in res if (n, g) in x and x[(n, g)][i] is not None]
                    return xs
                corr, t20 = col('todos', 0), col('todos', 1)
                favor = sum(1 for x in t20 if x > 50)
                celdas = [f'{fmean(corr):+.2f}' if corr else '—', f'{fmean(t20):.1f}' if t20 else '—', f'{favor}/{len(t20)}']
                celdas += [f'{fmean(xs):.1f}' if (xs := col(t, 1)) else '—' for t in TIPOS]
                celdas.append(f'{fmean(col("todos", 2)):.0f}' if col('todos', 2) else '—')
                lineas.append(f'| {n} | ' + ' | '.join(celdas) + ' |')
            lineas.append('')
    return '\n'.join(lineas)


def analizar(datos: dict, hoy: dt.date, desde: dt.date = dt.date(2019, 6, 30), log=print) -> str:
    """Calcula una foto por corte y cruza cada una con las de 1 y 3 años después."""
    fotos = {}
    for c in cortes(desde, hoy):
        t0 = dt.datetime.now()
        fotos[c] = foto(datos, c)
        log(f'{c}: {sum(1 for f in fotos[c].values() if f["bloques"])} fondos con nota · {(dt.datetime.now() - t0).seconds} s')
    resultados = {}
    for c in fotos:
        for h in HORIZONTES:
            despues = dt.date(c.year + h, c.month, c.day)
            if despues in fotos:
                for r in RESULTADOS:
                    resultados[(c, h, r)] = evaluar(fotos[c], fotos[despues], datos['fondos'], h, r)
    return (por_tipo(fotos, datos['fondos']) + '\n' + comparar_notas(fotos, datos['fondos']) + '\n' + informe(resultados) + '\n' + validar(fotos, datos['fondos'])
            + '\n' + comparar_propios(fotos, datos['fondos']))


# ------------------------------------------------------------------ validación fuera de muestra
# Los pesos por tipo se eligen con los cortes cuyo resultado a 1 año acaba antes de SEPARACION (entreno) y se miden con
# los cortes desde SEPARACION (prueba), que no comparten ningún dato futuro con el entreno. Objetivo del entreno: el
# percentil futuro medio del top 20 % en rentabilidad y Sharpe a 1 año (la caída solo se mira en la prueba).
SEPARACION = dt.date(2022, 6, 30)
OBJETIVO = ('rentabilidad', 'sharpe')
PASO = 10  # los pesos van de 10 en 10 y suman 100: 1.001 repartos


def repartos(paso: int = PASO) -> list[dict[str, int]]:
    """Todos los repartos de 100 entre los bloques de la nota, en pasos de `paso`."""
    def rec(i: int, resto: int) -> list[dict[str, int]]:
        if i == len(BLOQUES) - 1:
            return [{BLOQUES[i]: resto * paso}]
        return [{BLOQUES[i]: k * paso, **r} for k in range(resto + 1) for r in rec(i + 1, resto - k)]
    return rec(0, 100 // paso)


def mejores(grupos: list[list[tuple[dict, float]]], pesos: dict[str, float]) -> list[float]:
    """Percentiles futuros del 20 % con mejor nota de cada categoría ({bloques}, percentil futuro) con esos pesos."""
    out = []
    for xs in grupos:
        con = sorted(((n, y) for b, y in xs if (n := m.ponderar(b, pesos)) is not None), key=lambda x: -x[0])
        if len(con) >= MIN_CATEGORIA:
            out += [y for _, y in con[:math.ceil(len(con) / 5)]]
    return out


def validar(fotos: dict[dt.date, dict], fondos: dict[str, dict], separacion: dt.date = SEPARACION) -> str:
    """Elige el mejor reparto de cada tipo con los cortes de entreno y lo compara con los demás en los de prueba."""
    def mas(c: dt.date, h: int) -> dt.date:
        return dt.date(c.year + h, c.month, c.day)

    # {(corte, horizonte, resultado): {tipo: [[(bloques, percentil futuro)] por categoría]}}
    g: dict[tuple, dict[str, list]] = {}
    for c in fotos:
        for h in HORIZONTES:
            if mas(c, h) in fotos:
                for r in RESULTADOS:
                    x: dict[str, list] = defaultdict(list)
                    for cat, xs in muestra(fotos[c], fotos[mas(c, h)], fondos, h, r).items():
                        x[tipo(cat)].append([(fotos[c][i]['bloques'], y) for i, y in xs])
                    g[(c, h, r)] = x
    entreno = sorted(c for c in fotos if (c, 1, OBJETIVO[0]) in g and mas(c, 1) <= separacion)
    prueba = sorted(c for c in fotos if c >= separacion)
    if not entreno or not prueba:
        return ''

    def media_cortes(cs, h, r, t, pesos) -> list[float]:
        return [fmean(xs) for c in cs if (c, h, r) in g and (xs := mejores(g[(c, h, r)].get(t, []), pesos))]

    elegido = {}
    for t in TIPOS:
        def puntos(p):
            xs = [x for r in OBJETIVO for x in media_cortes(entreno, 1, r, t, p)]
            return fmean(xs) if xs else 0.0
        elegido[t] = max(repartos(), key=puntos)
    candidatos = {'actual': {t: m.PESOS_NOTA for t in TIPOS}, 'por tipo (a mano)': REPARTOS['por tipo'],
                  'elegido en el entreno': elegido, 'fable': REPARTOS['fable'],
                  'solo coste': {t: {'coste': 100} for t in TIPOS}}

    lineas = ['## Validación fuera de muestra', '',
              f'Entreno: {len(entreno)} cortes ({entreno[0]} a {entreno[-1]}, resultado a 1 año antes de {separacion}). '
              f'Prueba: cortes desde {separacion}. Cifra: percentil futuro medio del top 20 % (50 = azar); «a favor», '
              'cortes de prueba por encima de 50.', '', '### Reparto elegido en el entreno', '',
              '| Tipo | ' + ' | '.join(BLOQUES) + ' |', '|---|' + '---:|' * len(BLOQUES)]
    lineas += [f'| {t} | ' + ' | '.join(str(elegido[t][b]) for b in BLOQUES) + ' |' for t in TIPOS]
    for h in HORIZONTES:
        for r in RESULTADOS:
            cs = [c for c in prueba if (c, h, r) in g]
            if not cs:
                continue
            lineas += ['', f'### Prueba · {NOMBRE[r]} a {h} año{"s" if h > 1 else ""} · {len(cs)} cortes ({cs[0]} a {cs[-1]})', '',
                       '| Reparto | Todos | A favor | ' + ' | '.join(TIPOS) + ' | Entreno (todos) |', '|---|---:|---:|' + '---:|' * (len(TIPOS) + 1)]
            for nombre, rep in candidatos.items():
                def todos(cs_):
                    return [fmean(xs) for c in cs_ if (c, h, r) in g
                            and (xs := [y for t in TIPOS for y in mejores(g[(c, h, r)].get(t, []), rep[t])])]
                tt, en = todos(cs), todos(entreno)
                if not tt:
                    continue
                celdas = [f'{fmean(tt):.1f}', f'{sum(x > 50 for x in tt)}/{len(tt)}']
                celdas += [f'{fmean(xs):.1f}' if (xs := media_cortes(cs, h, r, t, rep[t])) else '—' for t in TIPOS]
                celdas.append(f'{fmean(en):.1f}' if en else '—')
                lineas.append(f'| {nombre} | ' + ' | '.join(celdas) + ' |')
    return '\n'.join(lineas) + '\n'


# ------------------------------------------------------------------ bloques propios por tipo
# Indexados: Consistencia = seguimiento del índice (tracking difference + tracking error); monetarios: Rentabilidad de
# las últimas 13 semanas. La TIR de renta fija no se puede probar (solo hay la de hoy). Se compara la nota con y sin
# ellos, con los pesos actuales y con unos pesos propios para indexados y monetarios (los de la propuesta de Fable).
GRUPOS = ('renta variable', 'renta fija', 'mixto', 'monetario', 'indexados')
PESOS_PROPIOS = {
    'indexados': {'riesgo': 0, 'consistencia': 60, 'coste': 30, 'proteccion': 10, 'rentabilidad': 0},
    'monetario': {'riesgo': 10, 'consistencia': 0, 'coste': 20, 'proteccion': 10, 'rentabilidad': 60},
}


def comparar_propios(fotos: dict[dt.date, dict], fondos: dict[str, dict], separacion: dt.date = SEPARACION) -> str:
    def grupo(isin: str, f: dict) -> str:
        return 'indexados' if f.get('indexada') else tipo(fondos[isin].get('categoria'))

    variantes = {'sin bloques propios': ('sin_propios', {}), 'con bloques propios': ('bloques', {}),
                 'con bloques propios y pesos propios': ('bloques', PESOS_PROPIOS)}
    # {(variante, corte, h, r, grupo): [percentiles futuros del top 20 %]}
    res: dict[tuple, list[float]] = defaultdict(list)
    for c in fotos:
        for h in HORIZONTES:
            d = dt.date(c.year + h, c.month, c.day)
            if d not in fotos:
                continue
            for r in RESULTADOS:
                for cat, xs in muestra(fotos[c], fotos[d], fondos, h, r).items():
                    por_grupo: dict[str, list] = defaultdict(list)
                    for i, y in xs:
                        por_grupo[grupo(i, fotos[c][i])].append((i, y))
                    for gr, ys in por_grupo.items():
                        for nombre, (campo, pesos) in variantes.items():
                            p = pesos.get(gr, m.PESOS_NOTA)
                            res[(nombre, c, h, r, gr)] += mejores([[(fotos[c][i][campo], y) for i, y in ys]], p)
    lineas = ['## Bloques propios por tipo', '',
              'Percentil futuro medio del top 20 % de cada categoría (50 = azar), por grupo; indexados aparte de su tipo. '
              f'Prueba: cortes desde {separacion}.', '']
    for h in HORIZONTES:
        for r in RESULTADOS:
            for etiqueta, filtro in (('todos los cortes', lambda c: True), ('prueba', lambda c: c >= separacion)):
                lineas += [f'### {NOMBRE[r]} a {h} año{"s" if h > 1 else ""} · {etiqueta}', '',
                           '| Variante | ' + ' | '.join(GRUPOS) + ' |', '|---|' + '---:|' * len(GRUPOS)]
                for nombre in variantes:
                    celdas = []
                    for gr in GRUPOS:
                        xs = [fmean(v) for (n, c, hh, rr, g), v in res.items()
                              if n == nombre and hh == h and rr == r and g == gr and filtro(c) and v]
                        n_ = sum(len(v) for (n, c, hh, rr, g), v in res.items()
                                 if n == nombre and hh == h and rr == r and g == gr and filtro(c))
                        celdas.append(f'{fmean(xs):.1f} ({n_ // max(len(xs), 1)})' if xs else '—')
                    lineas.append(f'| {nombre} | ' + ' | '.join(celdas) + ' |')
                lineas.append('')
    return '\n'.join(lineas)


# ------------------------------------------------------------------ nota de hoy frente a la nueva
# Criterio (especificación, «La nota nueva»): la nueva sustituye a la de hoy si el 20 % con mejor nota de cada categoría
# bate a su índice en los años siguientes más a menudo que con la de hoy y su caída máxima posterior no es peor, en
# conjunto y en las categorías pequeñas. Muestra: fondos activos con las dos notas, una clase por fondo.
PEQUENA = 10
# Repartos centrados en el coste (lo único que predice batir al índice) con algo de protección (que reduce la caída)
CANDIDATOS = {'coste 100': {'coste': 100}, 'coste 80 · protección 20': {'coste': 80, 'proteccion': 20},
              'coste 70 · protección 30': {'coste': 70, 'proteccion': 30},
              'coste 60 · protección 40': {'coste': 60, 'proteccion': 40},
              'coste 60 · protección 20 · consistencia 20': {'coste': 60, 'proteccion': 20, 'consistencia': 20},
              'coste 50 · protección 25 · consistencia 25': {'coste': 50, 'proteccion': 25, 'consistencia': 25}}


def seleccion(antes: dict[str, dict], despues: dict[str, dict], fondos: dict[str, dict], h: int
              ) -> dict[str, list[tuple[dict[str, float], float, float]]]:
    """{categoría: [({puntuación: valor}, exceso futuro sobre el índice, caída máxima futura)]} de un corte. Puntuaciones:
    las dos notas y cada bloque de cada una."""
    ke, kc = (f'{h}a', 'diferencia_seguimiento'), (f'{h}a', 'max_caida')
    elegida: dict[str, str] = {}
    for isin in sorted(antes, key=orden_clase(fondos)):
        f, a, v = fondos[isin], antes[isin], despues.get(isin, {}).get('valores', {})
        if f.get('en_universo') and f.get('categoria') and a['bloques'] and a.get('nueva') is not None and ke in v and kc in v:
            elegida.setdefault(f.get('fund_id') or isin, isin)
    out: dict[str, list] = defaultdict(list)
    for i in elegida.values():
        a = antes[i]
        hoy_ = m.ponderar(a['bloques'], m.PESOS_TIPO[m.grupo_pesos(fondos[i]['categoria'], False)])
        if hoy_ is not None:
            p = {'nota de hoy': hoy_, 'nota nueva': a['nueva'],
                 **{f'hoy · {b}': x for b, x in a['bloques'].items()},
                 **{f'nueva · {b}': x for b, x in a.get('bloques_nueva', {}).items()},
                 **{f'reparto {n}': x for n, w in CANDIDATOS.items() if (x := m.ponderar(a['bloques'], w)) is not None}}
            v = despues[i]['valores']
            out[fondos[i]['categoria']].append((p, v[ke], v[kc]))
    return out


def comparar_notas(fotos: dict[dt.date, dict], fondos: dict[str, dict]) -> str:
    # {(h, grupo, puntuación): [(% que bate, exceso medio, caída media, fondos) por corte]}
    res: dict[tuple, list[tuple]] = defaultdict(list)
    for c in fotos:
        for h in HORIZONTES:
            d = dt.date(c.year + h, c.month, c.day)
            if d not in fotos:
                continue
            elegidos: dict[tuple, list] = defaultdict(list)
            for cat, xs in seleccion(fotos[c], fotos[d], fondos, h).items():
                if len(xs) < 2:
                    continue
                grupos = ('todos', f'categorías de menos de {PEQUENA}') if len(xs) < PEQUENA else ('todos',)
                por = {'todos (sin elegir)': xs}
                for nombre in {k for p, _, _ in xs for k in p}:
                    con = sorted((x for x in xs if nombre in x[0]), key=lambda x: -x[0][nombre])
                    if len(con) >= 2:
                        por[nombre] = con[:math.ceil(len(con) / 5)]
                for g in grupos:
                    for nombre, ys in por.items():
                        elegidos[(g, nombre)] += ys
            for (g, nombre), ys in elegidos.items():
                res[(h, g, nombre)].append((c, 100 * fmean(y[1] > 0 for y in ys), 100 * fmean(y[1] for y in ys),
                                            100 * fmean(y[2] for y in ys), len(ys)))
    lineas = ['## Nota de hoy frente a la nueva', '',
              'El 20 % con mejor puntuación de cada categoría (al menos uno) en cada corte, y qué le pasó después: % que '
              'batió a su índice, exceso medio sobre él (% anual) y caída máxima media (%). Media de los cortes; «a favor», '
              'cortes en los que esa puntuación elige fondos que baten más a menudo que la nota de hoy. Cada bloque, solo. '
              'Sin gestor ni tamaño (no hay historia).', '']
    for h in HORIZONTES:
        for g in ('todos', f'categorías de menos de {PEQUENA}'):
            base = {x[0]: x[1] for x in res.get((h, g, 'nota de hoy'), [])}
            if not base:
                continue
            nombres = sorted((n for (hh, gg, n) in res if hh == h and gg == g),
                             key=lambda n: (n != 'nota de hoy', n != 'nota nueva', n == 'todos (sin elegir)', n))
            lineas += [f'### A {h} año{"s" if h > 1 else ""} · {g} · {len(base)} cortes', '',
                       '| Puntuación | Bate al índice | Exceso medio | Caída máxima media | A favor | Fondos/corte |',
                       '|---|---:|---:|---:|---:|---:|']
            for n in nombres:
                xs = [x for x in res[(h, g, n)] if x[0] in base]
                favor = '' if n in ('nota de hoy', 'todos (sin elegir)') else f'{sum(x[1] > base[x[0]] for x in xs)}/{len(xs)}'
                lineas.append(f'| {n} | {fmean(x[1] for x in xs):.1f} % | {fmean(x[2] for x in xs):+.2f} | '
                              f'{fmean(x[3] for x in xs):.1f} | {favor} | {fmean(x[4] for x in xs):.0f} |')
            lineas.append('')
    return '\n'.join(lineas)


# ------------------------------------------------------------------ pesos de la nota por tipo de activo
# La nota de hoy (`PESOS_GRUPO`, sin Coste) en los fondos activos: en cada corte, el 20 % mejor y el 20 % peor de cada
# categoría según cada puntuación y qué les pasó después. Los pesos se buscan con una mitad de los cortes y se miden en
# la otra, y al revés: solo vale lo que aguanta en las dos.
BLOQUES_SIN_COSTE = ('proteccion', 'riesgo', 'consistencia', 'rentabilidad')
TIPOS_NUEVA = ('renta variable', 'renta fija', 'mixto', 'otros')
MITAD = {1: dt.date(2022, 6, 30), 3: dt.date(2021, 6, 30)}  # primer corte de la segunda mitad, por horizonte
Caso = tuple[dict[str, float], dict, float, float]  # bloques, percentiles, exceso futuro, caída futura


def casos_tipo(antes: dict[str, dict], despues: dict[str, dict], fondos: dict[str, dict], h: int) -> dict[str, list[list[Caso]]]:
    """{tipo: [fondos de cada categoría]} de un corte: activos con nota y resultado `h` años después, una clase por fondo."""
    ke, kc = (f'{h}a', 'diferencia_seguimiento'), (f'{h}a', 'max_caida')
    elegida: dict[str, str] = {}
    for i in sorted(antes, key=orden_clase(fondos)):
        f, v = fondos[i], despues.get(i, {}).get('valores', {})
        if f.get('en_universo') and f.get('categoria') and antes[i].get('bloques_nueva') and ke in v and kc in v:
            elegida.setdefault(f.get('fund_id') or i, i)
    por_cat: dict[str, list[Caso]] = defaultdict(list)
    for i in sorted(elegida.values()):
        v = despues[i]['valores']
        por_cat[fondos[i]['categoria']].append((antes[i]['bloques_nueva'], antes[i].get('pct', {}), v[ke], v[kc]))
    out: dict[str, list] = defaultdict(list)
    for cat, xs in por_cat.items():
        if len(xs) >= MIN_CATEGORIA:
            out[tipo(cat)].append(xs)
    return out


def extremos(categorias: list[list[Caso]], puntuar) -> tuple[float, ...] | None:
    """El 20 % mejor frente a todos y frente al peor: (% que bate del mejor, de todos, del peor, exceso mediano del mejor
    y de todos, caída media del mejor y de todos), con los fondos que tienen esa puntuación."""
    alto, bajo, todos = [], [], []
    for xs in categorias:
        con = sorted(((p, x[2], x[3]) for x in xs if (p := puntuar(x)) is not None), key=lambda x: -x[0])
        if len(con) >= MIN_CATEGORIA:
            k = math.ceil(len(con) / 5)
            alto += con[:k]
            bajo += con[-k:]
            todos += con
    if not todos:
        return None

    def bate(xs):
        return 100 * fmean(x[1] > 0 for x in xs)
    return (bate(alto), bate(todos), bate(bajo), 100 * median(x[1] for x in alto), 100 * median(x[1] for x in todos),
            100 * fmean(x[2] for x in alto), 100 * fmean(x[2] for x in todos))


def repartos_sin_coste() -> list[dict[str, int]]:
    """Todos los repartos de 100 entre los bloques de resultados, de 10 en 10."""
    return [dict(zip(BLOQUES_SIN_COSTE, (a, b, c, 100 - a - b - c)))
            for a in range(0, 101, 10) for b in range(0, 101 - a, 10) for c in range(0, 101 - a - b, 10)]


def por_tipo(fotos: dict[dt.date, dict], fondos: dict[str, dict]) -> str:
    casos = {}
    for h in HORIZONTES:
        for c in fotos:
            if (d := dt.date(c.year + h, c.month, c.day)) in fotos:
                casos[(h, c)] = casos_tipo(fotos[c], fotos[d], fondos, h)

    def con_pesos(pesos):
        return lambda x: m.ponderar(x[0], pesos)
    lineas = ['## Pesos de la nota por tipo (activos)', '',
              'El 20 % con mejor puntuación de cada categoría y qué le pasó después. Ventaja: puntos de % de fondos que baten '
              'a su referencia frente a todos los de la muestra. Mejor − peor: frente al 20 % peor. Exceso y caída: del 20 % '
              'mejor menos los de todos (caída positiva = cae menos). 1.ª y 2.ª: ventaja en cada mitad de los cortes.', '']
    for t in TIPOS_NUEVA:
        for h in HORIZONTES:
            cs = sorted(c for hh, c in casos if hh == h and casos[(h, c)].get(t))
            if not cs:
                continue

            def medir(puntuar, cortes_=cs):
                return [(c, e) for c in cortes_ if (e := extremos(casos[(h, c)][t], puntuar))]

            def ventaja(res):
                return fmean(e[0] - e[1] for _, e in res) if res else None
            puntuaciones_ = {'nota de hoy': con_pesos(m.PESOS_GRUPO[t]), 'nota con el coste a 45': con_pesos(m.PESOS_NOTA_NUEVA)}
            puntuaciones_ |= {f'bloque {b}': (lambda x, b=b: x[0].get(b)) for b in ('coste',) + BLOQUES_SIN_COSTE}
            claves = sorted({k for c in cs for xs in casos[(h, c)][t] for x in xs for k in x[1] if k[0] in ('1a', '3a', '5a', 'hist')})
            puntuaciones_ |= {f'{v} {n}': (lambda x, k=(v, n): x[1].get(k)) for v, n in claves}
            n = fmean(sum(map(len, casos[(h, c)][t])) for c in cs)
            lineas += [f'### {t} a {h} año{"s" if h > 1 else ""} · {len(cs)} cortes ({cs[0]} a {cs[-1]}) · {n:.0f} fondos por corte', '',
                       '| Puntuación | Bate | Ventaja | A favor | Mejor − peor | Exceso | Caída | 1.ª | 2.ª |', '|---|' + '---:|' * 8]
            primera, segunda = [c for c in cs if c < MITAD[h]], [c for c in cs if c >= MITAD[h]]

            def fila(nombre, puntuar):
                res = medir(puntuar)
                if not res:
                    return None
                a, b = (ventaja([r for r in res if r[0] in g]) for g in (primera, segunda))
                es = [e for _, e in res]
                return (f'| {nombre} | {fmean(e[0] for e in es):.0f} % | {ventaja(res):+.1f} | {sum(e[0] > e[1] for e in es)}/{len(es)} | '
                        f'{fmean(e[0] - e[2] for e in es):+.1f} | {fmean(e[3] - e[4] for e in es):+.2f} | '
                        f'{fmean(e[5] - e[6] for e in es):+.1f} | ' + ' | '.join('—' if x is None else f'{x:+.1f}' for x in (a, b)) + ' |')
            lineas += [f for n_, p in puntuaciones_.items() if (f := fila(n_, p))]
            lineas += ['', 'Ventaja de la nota de hoy, corte a corte: ' + ' · '.join(
                f'{c:%m/%y} {e[0] - e[1]:+.0f}' for c, e in medir(puntuaciones_['nota de hoy'])), '']
            if not primera or not segunda:
                continue
            todos = [(w, medir(con_pesos(w))) for w in repartos_sin_coste()]
            tabla = [(w, ventaja([r for r in res if r[0] in primera]), ventaja([r for r in res if r[0] in segunda])) for w, res in todos]
            tabla = [x for x in tabla if None not in x]
            if not tabla:
                continue
            medias = [fmean(x[k] for x in tabla) for k in (1, 2)]
            corr = correlation([x[1] for x in tabla], [x[2] for x in tabla]) if len({x[1] for x in tabla}) > 1 < len({x[2] for x in tabla}) else 0
            lineas += [f'Repartos ({len(tabla)}): ventaja media {medias[0]:+.1f} en la 1.ª mitad y {medias[1]:+.1f} en la 2.ª; '
                       f'correlación entre mitades {corr:+.2f}.', '',
                       '| Elegido en | ' + ' | '.join(BLOQUES_SIN_COSTE) + ' | 1.ª | 2.ª |', '|---|' + '---:|' * 6]
            for nombre, orden in (('1.ª', lambda x: x[1]), ('2.ª', lambda x: x[2]), ('la peor de las dos', lambda x: min(x[1:]))):
                for w, a, b in sorted(tabla, key=orden, reverse=True)[:3]:
                    lineas.append(f'| {nombre} | ' + ' | '.join(str(w[k]) for k in BLOQUES_SIN_COSTE) + f' | {a:+.1f} | {b:+.1f} |')
            lineas.append('')
    return '\n'.join(lineas)
