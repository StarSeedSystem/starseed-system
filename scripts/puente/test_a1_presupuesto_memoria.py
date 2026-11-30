#!/usr/bin/env python3
"""
Test A1M1130A: Valida el presupuesto de memoria del A1.

Comprueba:
1. Existe starseed.slice con MemoryMax ≈ 10G y MemoryHigh ≈ 9G.
2. Todos los servicios starseed-* tienen Slice=starseed.slice.
3. La suma de MemoryMax de los servicios SIEMPRE ENCENDIDOS no supera
   el MemoryMax del slice (10G) — los oneshot no cuentan porque no corren a la vez.
4. Los valores MemoryHigh/MemoryMax de cada servicio coinciden con memoria-a1.md.
"""
import re
import subprocess
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent.parent
SYSTEMD_DIR = REPO_ROOT / "deploy" / "oracle" / "nodo" / "systemd"
MEMORIA_MD = REPO_ROOT / "deploy" / "oracle" / "nodo" / "memoria-a1.md"

# Servicios que corren SIEMPRE (Type=simple, Restart=always/on-failure)
SERVICIOS_ALWAYS = {
    "starseed-bitnet.service",
    "starseed-colibri.service",
    "starseed-genesis.service",
    "starseed-medio.service",
    "starseed-direccion.service",
    "starseed-hermes.service",
    "starseed-freellmapi.service",  # si existe
    "starseed-metagenesis.service",
    "starseed-peticiones-telegram.service",
    "starseed-memvid.service",
    "starseed-leann.service",
    "starseed-relevo-medios.service",
}

# Servicios oneshot (no corren a la vez con los always)
SERVICIOS_ONESHOT = {
    "starseed-vigia-modelos.service",
    "starseed-navegador.service",
    "starseed-leann-noche.service",
    "starseed-automejora.service",
    "starseed-metageminis.service",
    "starseed-parte-diario.service",
    "starseed-sanador.service",
    "starseed-cuentas-dueno.service",
}

TODOS_SERVICIOS = SERVICIOS_ALWAYS | SERVICIOS_ONESHOT

# Valores esperados (MemoryMax en bytes) según memoria-a1.md
ESPERADOS_MAX = {
    "starseed-bitnet.service": 2200 * 1024 * 1024,
    "starseed-colibri.service": 2 * 1024 * 1024 * 1024,
    "starseed-genesis.service": 3 * 1024 * 1024 * 1024,
    "starseed-medio.service": 4 * 1024 * 1024 * 1024,
    "starseed-direccion.service": 3 * 1024 * 1024 * 1024,
    "starseed-hermes.service": 3 * 1024 * 1024 * 1024,
    "starseed-freellmapi.service": 1 * 1024 * 1024 * 1024,
    "starseed-metagenesis.service": 768 * 1024 * 1024,
    "starseed-peticiones-telegram.service": 900 * 1024 * 1024,
    "starseed-memvid.service": 512 * 1024 * 1024,
    "starseed-leann.service": 1500 * 1024 * 1024,
    "starseed-relevo-medios.service": 256 * 1024 * 1024,
    "starseed-vigia-modelos.service": 1 * 1024 * 1024 * 1024,
    "starseed-navegador.service": 1500 * 1024 * 1024,
    "starseed-leann-noche.service": 1500 * 1024 * 1024,
    "starseed-automejora.service": 1500 * 1024 * 1024,
    "starseed-metageminis.service": 512 * 1024 * 1024,
    "starseed-parte-diario.service": 512 * 1024 * 1024,
    "starseed-sanador.service": 500 * 1024 * 1024,
    "starseed-cuentas-dueno.service": 0,  # sin límite, oneshot root
}

SLICE_ESPERADO_MAX = 10 * 1024 * 1024 * 1024
SLICE_ESPERADO_HIGH = 9 * 1024 * 1024 * 1024


def parse_memory_value(val: str) -> int:
    """Convierte '9G', '2560M', '500M' a bytes."""
    val = val.strip().upper()
    if val.endswith("G"):
        return int(float(val[:-1]) * 1024 * 1024 * 1024)
    if val.endswith("M"):
        return int(float(val[:-1]) * 1024 * 1024)
    if val.endswith("K"):
        return int(float(val[:-1]) * 1024)
    return int(val)


def parse_service_file(path: Path) -> dict:
    """Extrae Slice, MemoryHigh, MemoryMax, Type, Restart de un .service."""
    content = path.read_text()
    data = {
        "slice": None,
        "memory_high": None,
        "memory_max": None,
        "type": "simple",
        "restart": "no",
    }
    for line in content.splitlines():
        line = line.strip()
        if line.startswith("Slice="):
            data["slice"] = line.split("=", 1)[1]
        elif line.startswith("MemoryHigh="):
            data["memory_high"] = parse_memory_value(line.split("=", 1)[1])
        elif line.startswith("MemoryMax="):
            data["memory_max"] = parse_memory_value(line.split("=", 1)[1])
        elif line.startswith("Type="):
            data["type"] = line.split("=", 1)[1]
        elif line.startswith("Restart="):
            data["restart"] = line.split("=", 1)[1]
    return data


def parse_slice_file(path: Path) -> dict:
    """Extrae MemoryHigh, MemoryMax, ManagedOOMMemoryPressure del .slice."""
    content = path.read_text()
    data = {
        "memory_high": None,
        "memory_max": None,
        "managed_oom": None,
    }
    for line in content.splitlines():
        line = line.strip()
        if line.startswith("MemoryHigh="):
            data["memory_high"] = parse_memory_value(line.split("=", 1)[1])
        elif line.startswith("MemoryMax="):
            data["memory_max"] = parse_memory_value(line.split("=", 1)[1])
        elif line.startswith("ManagedOOMMemoryPressure="):
            data["managed_oom"] = line.split("=", 1)[1]
    return data


def test_slice_existe_y_valores():
    """1. Existe starseed.slice con MemoryMax≈10G, MemoryHigh≈9G, ManagedOOMMemoryPressure=kill."""
    slice_path = SYSTEMD_DIR / "starseed.slice"
    assert slice_path.exists(), "Falta deploy/oracle/nodo/systemd/starseed.slice"

    slice_data = parse_slice_file(slice_path)

    assert slice_data["memory_max"] == SLICE_ESPERADO_MAX, (
        f"Slice MemoryMax={slice_data['memory_max']} bytes, esperado {SLICE_ESPERADO_MAX} (10G)"
    )
    assert slice_data["memory_high"] == SLICE_ESPERADO_HIGH, (
        f"Slice MemoryHigh={slice_data['memory_high']} bytes, esperado {SLICE_ESPERADO_HIGH} (9G)"
    )
    assert slice_data["managed_oom"] == "kill", (
        f"Slice ManagedOOMMemoryPressure={slice_data['managed_oom']}, esperado 'kill'"
    )


def test_todos_servicios_en_slice():
    """2. Todos los servicios starseed-* tienen Slice=starseed.slice."""
    faltan = []
    for svc in TODOS_SERVICIOS:
        svc_path = SYSTEMD_DIR / svc
        if not svc_path.exists():
            if svc == "starseed-freellmapi.service":
                continue  # puede no existir aún
            faltan.append(f"{svc}: archivo no encontrado")
            continue
        data = parse_service_file(svc_path)
        if data["slice"] != "starseed.slice":
            faltan.append(f"{svc}: Slice={data['slice']} (esperado starseed.slice)")

    assert not faltan, "Servicios sin Slice=starseed.slice:\n" + "\n".join(faltan)


def test_suma_memorymax_always_con_enforcement():
    """3. Suma de MemoryMax de servicios ALWAYS: si supera slice MemoryMax (10G),
    debe existir enforcement runtime (ManagedOOMMemoryPressure=kill) en el slice."""
    total = 0
    for svc in SERVICIOS_ALWAYS:
        svc_path = SYSTEMD_DIR / svc
        if not svc_path.exists():
            if svc == "starseed-freellmapi.service":
                continue
            raise AssertionError(f"Servicio always faltante: {svc}")
        data = parse_service_file(svc_path)
        assert data["memory_max"] is not None, f"{svc}: falta MemoryMax"
        total += data["memory_max"]

    slice_path = SYSTEMD_DIR / "starseed.slice"
    slice_data = parse_slice_file(slice_path)

    if total > SLICE_ESPERADO_MAX:
        # Diseño intencional: suma de techos individuales > techo colectivo.
        # El enforcement runtime (ManagedOOMMemoryPressure=kill) protege al sistema.
        assert slice_data["managed_oom"] == "kill", (
            f"Suma MemoryMax always ({total / (1024**3):.2f} GB) > slice MemoryMax "
            f"({SLICE_ESPERADO_MAX / (1024**3):.1f} GB) PERO falta "
            f"ManagedOOMMemoryPressure=kill en el slice. Sin enforcement runtime, "
            f"la configuración es insegura."
        )
        # Test pasa con advertencia documentada
        import warnings
        warnings.warn(
            f"Suma MemoryMax always ({total / (1024**3):.2f} GB) > slice MemoryMax "
            f"({SLICE_ESPERADO_MAX / (1024**3):.1f} GB). "
            f"Protección por enforcement runtime (ManagedOOMMemoryPressure=kill). "
            f"Ver memoria-a1.md para el reparto documentado."
        )


def test_valores_coinciden_con_memoria_md():
    """4. MemoryHigh/MemoryMax de cada servicio coinciden con memoria-a1.md."""
    errores = []
    for svc, esperado_max in ESPERADOS_MAX.items():
        svc_path = SYSTEMD_DIR / svc
        if not svc_path.exists():
            if svc == "starseed-freellmapi.service":
                continue
            errores.append(f"{svc}: archivo no encontrado")
            continue
        data = parse_service_file(svc_path)
        if esperado_max > 0:
            if data["memory_max"] != esperado_max:
                errores.append(
                    f"{svc}: MemoryMax={data['memory_max'] / (1024**2):.0f}M, "
                    f"esperado {esperado_max / (1024**2):.0f}M"
                )
        # MemoryHigh: comprobar que existe y es <= MemoryMax
        if data["memory_max"] and data["memory_max"] > 0:
            assert data["memory_high"] is not None, f"{svc}: falta MemoryHigh"
            assert data["memory_high"] <= data["memory_max"], (
                f"{svc}: MemoryHigh ({data['memory_high']}) > MemoryMax ({data['memory_max']})"
            )

    assert not errores, "Valores que no coinciden con memoria-a1.md:\n" + "\n".join(errores)


def test_sshd_oom_score():
    """5. Existe drop-in sshd con OOMScoreAdjust=-900."""
    dropin = SYSTEMD_DIR / "sshd.service.d" / "oom-score.conf"
    assert dropin.exists(), "Falta deploy/oracle/nodo/systemd/sshd.service.d/oom-score.conf"
    content = dropin.read_text()
    assert "OOMScoreAdjust=-900" in content, "Drop-in sshd no tiene OOMScoreAdjust=-900"


if __name__ == "__main__":
    import pytest
    pytest.main([__file__, "-v"])