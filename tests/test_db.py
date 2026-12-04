import datetime as dt

from fondos.db import escribir_cache, leer_cache, mezclar_paquetes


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
