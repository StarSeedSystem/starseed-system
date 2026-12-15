from colab_usos import elegir_trabajos_colab

def test_no_disponible():
    medio = {"estado": "no_disponible"}
    res = elegir_trabajos_colab([], medio, 0)
    assert res["motivo_global"] == "Colab no está disponible ahora."

def test_cupo_agotado():
    medio = {"estado": "listo"}
    res = elegir_trabajos_colab([], medio, 3, tope_dia=3)
    assert res["motivo_global"] == "Ya se usó el cupo de hoy."

def test_filtro_privado_y_tipo():
    medio = {"estado": "listo"}
    trabajos = [
        {"id": "1", "tipo": "imagen", "privado": True, "prioridad": 1},
        {"id": "2", "tipo": "texto", "privado": False, "prioridad": 1},
        {"id": "3", "tipo": "video", "privado": False, "prioridad": 1}
    ]
    res = elegir_trabajos_colab(trabajos, medio, 0)
    assert "1" in [d["id"] for d in res["descartados"]]
    assert "2" in [d["id"] for d in res["descartados"]]
    assert res["mandar"] == ["3"]

def test_prioridad_y_cupo():
    medio = {"estado": "listo"}
    trabajos = [
        {"id": "A", "tipo": "imagen", "privado": False, "prioridad": 1},
        {"id": "B", "tipo": "imagen", "privado": False, "prioridad": 2},
        {"id": "C", "tipo": "imagen", "privado": False, "prioridad": 3}
    ]
    res = elegir_trabajos_colab(trabajos, medio, 0, tope_dia=2)
    # Debe mandar C (3) y B (2), descartar A (1)
    assert res["mandar"] == ["C", "B"]
    assert "A" in [d["id"] for d in res["descartados"]]
