import datetime as dt

import pytest

from fondos import analisis, calculo, fiabilidad
from fondos.nucleo import metricas as m
from tests.test_calculo import HOY, datos_base

LUNES = dt.date(2026, 1, 5)
SEMANAS = [(LUNES + dt.timedelta(weeks=k)).isocalendar()[:2] for k in range(-10, 31)]  # la foto, en la posición 10


def serie(r, desde=0, hasta=len(SEMANAS)):
    return {k: 100 * (1 + r) ** i for i, k in list(enumerate(SEMANAS))[desde:hasta]}


def caso(n=10):
    """n fondos de una categoría: el de más nota es el que más bate después a su índice (plano)."""
    foto = [(f'F{i}', i * 100 / (n - 1)) for i in range(n)]
    fondos = {i: {'categoria': 'Global Equity', 'fund_id': i, 'ter': 1.0, 'gestion': 'activa'} for i, _ in foto}
    semanales = {f'F{i}': serie((i - (n - 1) / 2) / 1000) for i in range(n)}
    return dict(foto=foto, lunes=LUNES, semanas=13, semanales=semanales, refs={'x': serie(0)}, usa={i: 'x' for i in fondos}, fondos=fondos)


def por_quintil(filas, grupo='todos'):
    return {f[1]: f[2:] for f in filas if f[0] == grupo}


def test_la_nota_que_acierta():
    c = caso()
    q = por_quintil(fiabilidad.medir(**c))
    assert sorted(q) == [1, 2, 3, 4, 5] and [q[k][:2] for k in sorted(q)] == [(2, 0)] * 5
    assert q[1][2] == 100 and q[5][2] == 0 and q[1][3] > q[2][3] > 0 > q[5][3]
    assert q[1][3] == pytest.approx((1.0035 ** 13 + 1.0045 ** 13) / 2 - 1)
    assert q[1][4] == 0 and q[5][4] == pytest.approx((0.9955 ** 13 + 0.9965 ** 13) / 2 - 1)
    assert por_quintil(fiabilidad.medir(**c), 'renta variable') == q


def test_un_fondo_sin_datos_al_final_se_cuenta_aparte():
    c = caso()
    c['semanales']['F9'] = serie(0.0045, hasta=18)  # desaparece a mitad de plazo
    del c['semanales']['F0']
    q = por_quintil(fiabilidad.medir(**c))
    assert q[1][:2] == (1, 1) and q[5][:2] == (1, 1)
    for i in ('F1', 'F0'):
        c['semanales'].pop(i, None)
    assert por_quintil(fiabilidad.medir(**c))[5] == (0, 2, None, None, None)


def test_categorias_pequenas_clases_y_sin_percentil():
    c = caso()
    c['foto'] += [('P1', 100.0), ('P2', 0.0), ('F9b', 100.0), ('S', None)]
    c['fondos'] |= {'P1': {'categoria': 'Rara Equity', 'fund_id': 'P1', 'ter': 1.0}, 'P2': {'categoria': 'Rara Equity', 'fund_id': 'P2', 'ter': 1.0},
                    'F9b': {**c['fondos']['F9'], 'ter': 2.0}, 'S': {**c['fondos']['F9'], 'fund_id': 'S'}}
    assert sum(f[2] + f[3] for f in fiabilidad.medir(**c) if f[0] == 'todos') == 10


def test_un_plazo_sin_terminar_no_se_mide():
    c = caso()
    assert fiabilidad.medir(**{**c, 'semanas': 28}) != []   # acaba dos semanas antes del último dato
    assert fiabilidad.medir(**{**c, 'semanas': 29}) == []   # el último cierre puede faltar en muchos fondos
    assert fiabilidad.medir(**{**c, 'semanas': 52}) == []


def test_no_cuenta_nada_anterior_a_la_foto():
    c = caso()
    antes = fiabilidad.medir(**c)
    c['semanales']['F0'] = {k: v * (50 if i < 10 else 1) for i, (k, v) in enumerate(c['semanales']['F0'].items())}
    assert fiabilidad.medir(**c) == antes


def test_resultado_posterior():
    s, ref = serie(0.01), serie(0.005)
    x, caida = m.resultado_posterior(s, ref, SEMANAS[10], 13)
    assert x == pytest.approx(1.01 ** 13 - 1.005 ** 13) and caida == 0
    largo = {(LUNES + dt.timedelta(weeks=k)).isocalendar()[:2]: 1.001 ** k for k in range(160)}
    plano = {k: 1.0 for k in largo}
    assert m.resultado_posterior(largo, plano, SEMANAS[10], 156)[0] == pytest.approx(1.001 ** 52 - 1)  # a 3 años, por año
    del s[SEMANAS[23]]                       # sin la última semana: vale la anterior, en el fondo y en el índice
    assert m.resultado_posterior(s, ref, SEMANAS[10], 13)[0] == pytest.approx(1.01 ** 12 - 1.005 ** 12)
    del s[SEMANAS[22]], s[SEMANAS[21]]       # tres semanas sin precio: sin dato
    assert m.resultado_posterior(s, ref, SEMANAS[10], 13) is None
    assert m.resultado_posterior(serie(0.01), None, SEMANAS[10], 13) is None


def test_reconstruir_usa_solo_lo_que_se_sabia():
    d = datos_base()
    corte = dt.date(2025, 6, 30)
    r = analisis.recortar({**d, 'pesos': {}, 'diarios': {'X': {}}, 'patrimonio': {'X': {}}}, corte)
    assert all(max(s) <= corte for s in r['valores'].values()) and 'diarios' not in r and 'patrimonio' not in r and r['carteras'] == {}
    filas = fiabilidad.reconstruir(d, HOY, desde=corte)
    assert {(f[0], f[1]) for f in filas} <= {(dt.date(2025, 6, 30), 13), (dt.date(2025, 6, 30), 26), (dt.date(2025, 6, 30), 52), (dt.date(2025, 12, 29), 13), (dt.date(2025, 12, 29), 26), (dt.date(2026, 6, 29), 13)}
    assert filas and all(len(f) == 9 for f in filas)


def test_reconstruir_no_mira_los_precios_de_despues():
    corte = dt.date(2025, 6, 30)
    a, b = datos_base(), datos_base()
    for i, s in b['valores'].items():
        b['valores'][i] = {d: v * (1 + (hash(d) % 7) / 10 if d > corte else 1) for d, v in s.items()}
    notas = [calculo.calcular(analisis.recortar(x, corte), corte)[2] for x in (a, b)]
    assert notas[0] and notas[0] == notas[1]
    fotos = {f[0] for f in fiabilidad.reconstruir(a, HOY, desde=corte)}
    assert fotos == {dt.date(2025, 6, 30), dt.date(2025, 12, 29), dt.date(2026, 6, 29)}


class RepoFalso:
    def __init__(self, fecha):
        self.fecha, self.guardado = fecha, []

    def fotos_por_medir(self, plazos, margen):
        return [(self.fecha, 13)]

    def foto_notas(self, fecha):
        return [(f'F{i}', i * 10.0) for i in range(10)], {f'F{i}': {'categoria': 'Global Equity', 'fund_id': f'F{i}'} for i in range(10)}

    def guardar_fiabilidad(self, origen, filas):
        self.guardado += filas


def test_medir_notas_espera_si_faltan_precios_pero_no_siempre(monkeypatch):
    from fondos import __main__ as principal
    dias = [LUNES + dt.timedelta(days=4, weeks=k) for k in range(-5, 40)]
    fondos = {f'F{i}': {'categoria': 'Global Equity', 'divisa': 'EUR', 'indice_id': 'x', 'en_universo': True} for i in range(10)}
    datos = {'fondos': fondos | {'P': {'categoria': 'Global Equity', 'divisa': 'EUR', 'indice_id': None, 'en_universo': False}}, 'tipos': {}, 'estr': {d: 2.0 for d in dias},
             'indices': {'x': {'proxy_isin': 'P', 'componentes': None}}, 'categorias': {},
             'valores': {i: {d: 100.0 + k for k, d in enumerate(dias) if i in ('F0', 'P') or k < 10} for i in [*fondos, 'P']}}
    for semanas, guarda in ((15, False), (21, True)):  # con casi todos sin precio: a las 2 semanas espera; a las 8, lo apunta
        monkeypatch.setattr(principal, 'hoy', lambda: LUNES + dt.timedelta(weeks=semanas))
        repo = RepoFalso(LUNES)
        avisos = principal.medir_notas(repo, datos)
        assert bool(repo.guardado) == guarda and avisos == []
    datos['valores'] = {i: {d: 100.0 + k for k, d in enumerate(dias)} for i in datos['valores']}
    monkeypatch.setattr(principal, 'hoy', lambda: LUNES + dt.timedelta(weeks=15))
    repo = RepoFalso(LUNES)
    assert principal.medir_notas(repo, datos) == [] and repo.guardado


def test_medir_notas_no_tumba_la_tarea():
    from fondos import __main__ as principal

    class Roto(RepoFalso):
        def fotos_por_medir(self, plazos, margen):
            raise RuntimeError('sin tabla')
    assert 'sin tabla' in principal.medir_notas(Roto(LUNES), {})[0]
