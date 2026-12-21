import datetime as dt

from fondos.db import abrir_paquete, empaquetar, escribir_cache, leer_cache, mezclar_paquetes


def test_mezcla_cache_y_base(tmp_path):
    guardados = {('A', 2024): ([0], [1.0]), ('A', 2025): ([0], [2.0]), ('B', 2025): ([0], [3.0])}
    presentes = [('A', [2024, 2025]), ('C', [2026])]  # B ya no está en la base
    nuevos = [('A', 2025, [0, 1], [2.5, 2.6]), ('C', 2026, [3], [9.0])]
    p = mezclar_paquetes(guardados, presentes, nuevos)
    assert sorted(p) == [('A', 2024), ('A', 2025), ('C', 2026)]
    assert list(p[('A', 2025)][1]) == [2.5, 2.6] and list(p[('A', 2024)][1]) == [1.0]

    ruta = str(tmp_path / 'precios.pickle')
    assert leer_cache(ruta) == ({}, None) and leer_cache(None) == ({}, None)
    marca = dt.datetime(2026, 12, 4, tzinfo=dt.timezone.utc)
    escribir_cache(ruta, p, marca)
    assert leer_cache(ruta) == (p, marca)


def test_abrir_paquete():
    assert abrir_paquete('1011', 12345, 2, [0, 5, -50], None) == ([0, 2, 3], [123.45, 123.5, 123.0])
    assert abrir_paquete('0100', None, None, None, [1 / 3]) == ([1], [1 / 3])


def test_empaquetar_metricas():
    claves, por_fondo = empaquetar([('A', '3a', 'sharpe', 1.5, 33.3), ('B', '1a', 'sharpe', 2.0, None), ('A', '1a', 'sharpe', 0.5, 0.0)])
    assert claves == [(1, '1a', 'sharpe'), (2, '3a', 'sharpe')]
    assert por_fondo == {'A': ([2, 1], [1.5, 0.5], [33.3, 0.0]), 'B': ([1], [2.0], [None])}
