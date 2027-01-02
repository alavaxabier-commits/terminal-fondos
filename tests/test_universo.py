from fondos.__main__ import altas_myinvestor


class Repo:
    def __init__(self):
        self.guardados, self.registros = [], []

    def myinvestor_sin_ficha(self, tope):
        return ['ES0000000001', 'ES0000000002', 'ES0000000003'][:tope]

    def guardar_fondo(self, f):
        self.guardados.append(f['isin'])

    def registrar(self, *a):
        self.registros.append(a)


class Ms:
    def buscar(self, isin):
        if isin.endswith('2'):
            return None
        if isin.endswith('3'):
            raise ValueError('falla')
        return {'isin': isin}


def test_altas_desde_myinvestor():
    repo = Repo()
    assert altas_myinvestor(repo, Ms()) == (1, 1, 1)
    assert repo.guardados == ['ES0000000001'] and repo.registros[0][1] == 'ES0000000003'


def test_universo_sigue_si_el_buscador_no_responde(monkeypatch):
    import requests
    import fondos.__main__ as p

    class MsCaido:
        def universo(self, limite=None):
            raise requests.ConnectionError('caído')
            yield

    class RepoUniverso(Repo):
        def __getattr__(self, nombre):
            raise StopIteration(nombre)  # lo primero que se pide a la base después del catálogo y las altas

        def guardar_fondos(self, lote): pass
        def borrar_registro_antiguo(self): pass

    pasos = []
    monkeypatch.setattr(p, 'Morningstar', MsCaido)
    monkeypatch.setattr(p, 'descargar_myinvestor', lambda repo: pasos.append('catálogo') or ([], []))
    monkeypatch.setattr(p, 'altas_myinvestor', lambda repo, ms: pasos.append('altas') or (0, 0, 0))
    try:
        p.orden_universo(RepoUniverso(), None, 50, 3, 100, 10000)
    except StopIteration as e:
        pasos.append(str(e))
    assert pasos == ['catálogo', 'altas', 'n_universo']
