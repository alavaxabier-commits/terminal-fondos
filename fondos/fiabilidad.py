"""¿Acierta la nota? Cómo les fue después a los fondos según la nota que tenían: por quintil de su categoría, qué % batió a su
referencia, por cuánto y cuánto cayó. Con las notas publicadas (`nota_foto`) y, aparte, con una reconstrucción del pasado, que
sale mejor de lo real: solo tiene los fondos que siguen vivos y los pesos de la nota se eligieron con esos mismos años."""
from __future__ import annotations

import datetime as dt
from collections import defaultdict
from statistics import fmean, median

from .analisis import MIN_CATEGORIA, cortes, recortar
from .calculo import calcular, orden_clase, preparar
from .nucleo import metricas as m

PLAZOS = (13, 26, 52, 156)  # semanas
MAX_SIN_DATO, ESPERA = 0.2, 6  # si faltan más precios que eso, se espera hasta tantas semanas más antes de darlo por bueno
MARGEN = 2  # semanas de espera tras vencer un plazo: los fondos del universo se descargan una vez a la semana


def medir(foto: list[tuple[str, float | None]], lunes: dt.date, semanas: int, semanales: dict[str, dict], refs: dict[str, dict],
          usa: dict[str, str], fondos: dict[str, dict]) -> list[tuple]:
    """(grupo, quintil, n, sin_dato, % que bate, exceso mediano, caída media) de una foto (isin, percentil de la nota) pasadas
    `semanas`; vacío si aún no han pasado. Una clase por fondo y solo categorías con MIN_CATEGORIA fondos en la foto."""
    ultima = max((max(s) for s in semanales.values() if s), default=None)
    if ultima is None or m.lunes_de(ultima) < lunes + dt.timedelta(weeks=semanas + MARGEN):
        return []
    pct = {i: p for i, p in foto if p is not None and fondos.get(i, {}).get('categoria')}
    unicos: dict[str, str] = {}
    for i in sorted(pct, key=orden_clase(fondos)):
        unicos.setdefault(fondos[i].get('fund_id') or i, i)
    por_cat: dict[str, list[str]] = defaultdict(list)
    for i in unicos.values():
        por_cat[fondos[i]['categoria']].append(i)
    res: dict[tuple[str, int], list] = defaultdict(list)
    for isins in por_cat.values():
        for i in isins if len(isins) >= MIN_CATEGORIA else ():
            quintil = 5 - min(4, int(pct[i] // 20))
            r = m.resultado_posterior(semanales.get(i, {}), refs.get(usa.get(i, '')), lunes.isocalendar()[:2], semanas)
            for grupo in ('todos', m.grupo_pesos(fondos[i]['categoria'], fondos[i].get('gestion') == 'indexada')):
                res[(grupo, quintil)].append(r)
    # shortcut: la categoría y la gestión son las de hoy, no las de la foto; guardarlas en nota_foto si cambian mucho
    filas = []
    for (grupo, quintil), rs in sorted(res.items()):
        con = [r for r in rs if r]
        filas.append((grupo, quintil, len(con), len(rs) - len(con),
                      *((100 * fmean(x > 0 for x, _ in con), median(x for x, _ in con), fmean(c for _, c in con)) if con else (None,) * 3)))
    return filas


def reconstruir(datos: dict, hoy: dt.date, desde: dt.date = dt.date(2019, 6, 30), log=lambda x: None) -> list[tuple]:
    """Filas (foto, semanas, *medir) con las notas recalculadas en cada fin de semestre, con los precios de hasta
    ese día. Son de hoy la categoría, si es indexado, el índice, el TER y el universo, y la nota va sin Gestor ni Tamaño (`recortar`)."""
    _, semanales, _, _, refs, usa = preparar(datos)
    filas = []
    for corte in cortes(desde, hoy - dt.timedelta(weeks=PLAZOS[0] + MARGEN)):
        foto = [(i, p) for i, _, p, _ in calcular(recortar(datos, corte), corte)[2]]
        lunes = corte - dt.timedelta(days=corte.weekday())
        for semanas in PLAZOS:
            filas += [(lunes, semanas, *f) for f in medir(foto, lunes, semanas, semanales, refs, usa, datos['fondos'])]
        log(f'{corte}: {len(foto)} notas')
    return filas
