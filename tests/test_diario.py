from types import SimpleNamespace

from fondos import __main__ as m


def test_diario_calcula_metricas_aunque_morningstar_corte(monkeypatch):
    registro, hechas = [], []
    repo = SimpleNamespace(registrar=lambda *a: registro.append(a))

    def cortar(*a):
        raise m.Bloqueo('Morningstar responde 429')

    monkeypatch.setattr(m, 'orden_macro', lambda r: 0)
    monkeypatch.setattr(m, 'orden_precios', cortar)
    monkeypatch.setattr(m, 'orden_metricas', lambda r: hechas.append(1) or 0)
    assert m.ejecutar(SimpleNamespace(orden='diario', tanda=1), repo) == 1  # sigue acabando en rojo
    assert hechas == [1]
    assert registro == [('vigilancia', None, 'error', 'precios: Morningstar responde 429')]
