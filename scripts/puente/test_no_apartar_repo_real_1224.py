"""Una prueba nunca aparta el trabajo sin guardar del repositorio desde el que se lanza (CAL1224)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import apartar_arbol_sucio as A  # noqa: E402
import guardia_config_raiz as G  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


def test_apartar_no_mira_el_repo_real(monkeypatch):
    monkeypatch.setattr(A, "ROOT", REPO)
    monkeypatch.setattr(A, "_leer_porcelain", lambda: (_ for _ in ()).throw(AssertionError("no debía mirar el árbol")))
    assert A.apartar_si_lleva_tiempo() is False


def test_la_guardia_no_toca_el_repo_real(monkeypatch):
    monkeypatch.setattr(G, "_cambios", lambda raiz: (_ for _ in ()).throw(AssertionError("no debía mirar el árbol")))
    informe = G.revisar(raiz=REPO)
    assert "prueba" in informe["motivo"] and not informe["apartados"] and not informe["restaurados"]


def test_fuera_de_una_prueba_o_en_otro_repo_actua(monkeypatch, tmp_path):
    assert not G.en_prueba_sobre_repo_real(str(tmp_path))
    monkeypatch.delenv("PYTEST_CURRENT_TEST")
    assert not G.en_prueba_sobre_repo_real(REPO)
