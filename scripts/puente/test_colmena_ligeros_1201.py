"""Tests puros para COL1201F: aparatos con poca memoria también aportan agentes ligeros."""

from colmena_logica import capacidad_contenedor


def _base_cap(ram_mb: float, nucleos: int = 4, disco_libre_gb: float = 10.0, **extra) -> dict:
    return {
        "so": "linux",
        "ram_total_mb": ram_mb,
        "nucleos": nucleos,
        "disco_libre_gb": disco_libre_gb,
        "herramientas": {"git": True, "node": True, "python3": True, "opencode": True},
        "bateria": {"cargando": True, "nivel": 1.0},
        "red": {"medida": False},
        **extra,
    }


def test_maggabox_3_9gb_apto_dos_ligeros():
    """Maggabox (Debian 13, 4 núcleos, 3.9 GB RAM) → apto con 2 agentes ligeros."""
    cap = _base_cap(ram_mb=3.9 * 1024)
    res = capacidad_contenedor(cap)
    assert res["apto"] is True
    assert res["agentes"] == 2
    assert "liger" in res["motivo"].lower()
    assert "tipos_tarea" in res
    assert "scripts/**/*.py" in str(res["tipos_tarea"])
    assert "*.md" in str(res["tipos_tarea"])
    assert "*.json" in str(res["tipos_tarea"])
    assert "*.sh" in str(res["tipos_tarea"])
    assert "delega" in res["motivo"].lower() or "cloud" in res["motivo"].lower() or "github actions" in res["motivo"].lower()


def test_1gb_no_apto():
    """1 GB RAM → no apto (ni siquiera para ligeros)."""
    cap = _base_cap(ram_mb=1 * 1024)
    res = capacidad_contenedor(cap)
    assert res["apto"] is False
    assert res["agentes"] == 0


def test_2gb_un_ligero():
    """2 GB RAM → apto con 1 agente ligero."""
    cap = _base_cap(ram_mb=2 * 1024)
    res = capacidad_contenedor(cap)
    assert res["apto"] is True
    assert res["agentes"] == 1
    assert "liger" in res["motivo"].lower()


def test_6gb_sigue_siendo_normal():
    """6 GB RAM → sigue usando la lógica normal (no ligeros)."""
    cap = _base_cap(ram_mb=6 * 1024)
    res = capacidad_contenedor(cap)
    assert res["apto"] is True
    # Con 6 GB la lógica original da 2 agentes normales
    assert res["agentes"] >= 2
    assert "liger" not in res["motivo"].lower()


def test_tipos_tarea_ligeros_incluye_solo_permitidos():
    """Los tipos de tarea de agentes ligeros solo incluyen archivos que no necesitan tsc."""
    cap = _base_cap(ram_mb=3.9 * 1024)
    res = capacidad_contenedor(cap)
    tipos = res.get("tipos_tarea", [])
    # Solo patrones permitidos
    for t in tipos:
        assert any(p in t for p in ["scripts/**/*.py", "*.md", "*.json", "*.sh"])
    # No incluye patrones TypeScript/Next.js
    for t in tipos:
        assert "*.ts" not in t
        assert "*.tsx" not in t
        assert "next" not in t.lower()


if __name__ == "__main__":
    test_maggabox_3_9gb_apto_dos_ligeros()
    test_1gb_no_apto()
    test_2gb_un_ligero()
    test_6gb_sigue_siendo_normal()
    test_tipos_tarea_ligeros_incluye_solo_permitidos()
    print("✅ Todos los tests pasaron")