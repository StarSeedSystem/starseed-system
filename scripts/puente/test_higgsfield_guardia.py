#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pruebas de la guardia v2 de Higgsfield (HGF1129B · parte 2).

La guardia está en deploy/nodo/higgsfield-guardia.sh. Se prueba con:
- HIGGSFIELD_REAL=echo (binario falso que no gasta)
- STARSEED_REPO apuntando a un directorio temporal
- Sin escribir en ~/.starseed ni en starseed_memory_root del repo
"""
import json
import os
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

GUARDIA = Path(__file__).resolve().parents[2] / "deploy" / "nodo" / "higgsfield-guardia.sh"
assert GUARDIA.exists(), f"Guardia no encontrada en {GUARDIA}"


def _sha256_argv(argv):
    """Calcula sha256 del argv normalizado (igual que hash_argv en la guardia)."""
    import hashlib
    normalizado = ["higgsfield"] + [str(x) for x in argv]
    crudo = json.dumps(normalizado, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(crudo.encode("utf-8")).hexdigest()


def _escribir_aprobaciones(ruta, datos):
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with open(ruta, "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False)


def _correr_guardia(argv, *, repo, real_bin, aprobacion=None, extra_env=None):
    """Ejecuta la guardia y devuelve (codigo, stdout, stderr)."""
    env = os.environ.copy()
    env["STARSEED_REPO"] = str(repo)
    env["HIGGSFIELD_REAL"] = real_bin
    if aprobacion is not None:
        env["HIGGSFIELD_APROBACION"] = str(aprobacion)
    if extra_env:
        env.update(extra_env)
    proc = subprocess.run(
        ["bash", str(GUARDIA)] + argv,
        capture_output=True,
        text=True,
        env=env,
    )
    return proc.returncode, proc.stdout, proc.stderr


def _binario_echo_salida(salida_archivo, codigo=0):
    """Crea un binario falso que escribe argv en salida_archivo y sale con codigo."""
    script = f"""#!/usr/bin/env bash
printf '%s' "$*" > "{salida_archivo}"
exit {codigo}
"""
    with tempfile.NamedTemporaryFile(mode="w", suffix=".sh", delete=False) as f:
        f.write(script)
        ruta = f.name
    os.chmod(ruta, 0o755)
    return ruta


def test_comando_libre_account_status_se_ejecuta():
    """`account status --json` es libre: se ejecuta sin aprobación."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida)

        codigo, _, _ = _correr_guardia(["account", "status", "--json"], repo=repo, real_bin=real)

        assert codigo == 0, f"esperado 0, obtuvo {codigo}"
        assert salida.read_text() == "account status --json"


def test_comando_libre_propaga_codigo_del_cli():
    """Los comandos libres propagan el código de salida del CLI real."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida, codigo=7)

        codigo, _, _ = _correr_guardia(["account", "status", "--json"], repo=repo, real_bin=real)

        assert codigo == 7, f"esperado 7, obtuvo {codigo}"


def test_sin_id_aprobacion_devuelve_3():
    """Sin HIGGSFIELD_APROBACION, `generate ...` devuelve código 3."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida)

        codigo, _, _ = _correr_guardia(
            ["generate", "seedance_2_0", "--duration", "5"],
            repo=repo,
            real_bin=real,
            aprobacion=None,
        )

        assert codigo == 3, f"esperado 3, obtuvo {codigo}"


def test_id_inexistente_devuelve_3():
    """Con HIGGSFIELD_APROBACION a id que no existe, devuelve código 3."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        (repo / "starseed_memory_root" / "produccion" / "higgsfield").mkdir(parents=True)
        _escribir_aprobaciones(
            repo / "starseed_memory_root" / "produccion" / "higgsfield" / "aprobaciones.json",
            {},
        )
        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida)

        codigo, _, _ = _correr_guardia(
            ["generate", "seedance_2_0", "--duration", "5"],
            repo=repo,
            real_bin=real,
            aprobacion="no-existe",
        )

        assert codigo == 3, f"esperado 3, obtuvo {codigo}"


def test_aprobada_pero_orden_distinta_devuelve_3():
    """Aprobación existe pero el argv no coincide (sha256 distinto) → código 3."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        higgs_dir = repo / "starseed_memory_root" / "produccion" / "higgsfield"
        higgs_dir.mkdir(parents=True)

        orden = ["generate", "seedance_2_0", "--duration", "5"]
        sha = _sha256_argv(orden)
        _escribir_aprobaciones(
            higgs_dir / "aprobaciones.json",
            {"h1": {"id": "h1", "estado": "aprobada", "por": "Maggasukha",
                    "cuando": "2026-11-30T10:00:00+00:00", "sha256": sha}},
        )

        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida)

        codigo, _, _ = _correr_guardia(
            ["generate", "seedance_2_0", "--duration", "5", "--resolution", "1080p"],
            repo=repo,
            real_bin=real,
            aprobacion="h1",
        )

        assert codigo == 3, f"esperado 3, obtuvo {codigo}"


def test_aprobada_y_misma_orden_pasa():
    """Aprobación válida y argv exacto → código 0 y llega al CLI real."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        higgs_dir = repo / "starseed_memory_root" / "produccion" / "higgsfield"
        higgs_dir.mkdir(parents=True)

        orden = ["generate", "seedance_2_0", "--duration", "5"]
        sha = _sha256_argv(orden)
        _escribir_aprobaciones(
            higgs_dir / "aprobaciones.json",
            {"h1": {"id": "h1", "estado": "aprobada", "por": "Maggasukha",
                    "cuando": "2026-11-30T10:00:00+00:00", "sha256": sha}},
        )

        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida)

        codigo, _, _ = _correr_guardia(
            orden,
            repo=repo,
            real_bin=real,
            aprobacion="h1",
        )

        assert codigo == 0, f"esperado 0, obtuvo {codigo}"
        assert salida.read_text() == "generate seedance_2_0 --duration 5"


def test_sintaxis_con_ejecutable_incluido_pasa():
    """Si la orden viene con 'higgsfield' al principio, se quita y pasa igual."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        higgs_dir = repo / "starseed_memory_root" / "produccion" / "higgsfield"
        higgs_dir.mkdir(parents=True)

        orden = ["generate", "seedance_2_0", "--duration", "5"]
        sha = _sha256_argv(orden)
        _escribir_aprobaciones(
            higgs_dir / "aprobaciones.json",
            {"h1": {"id": "h1", "estado": "aprobada", "por": "Maggasukha",
                    "cuando": "2026-11-30T10:00:00+00:00", "sha256": sha}},
        )

        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida)

        codigo, _, _ = _correr_guardia(
            ["higgsfield", "generate", "seedance_2_0", "--duration", "5"],
            repo=repo,
            real_bin=real,
            aprobacion="h1",
        )

        assert codigo == 0, f"esperado 0, obtuvo {codigo}"
        assert salida.read_text() == "generate seedance_2_0 --duration 5"


def test_comando_bloqueado_delete_devuelve_3():
    """`delete` está bloqueado aunque no gaste (regla de la guardia)."""
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        salida = Path(tmp) / "salida.txt"
        real = _binario_echo_salida(salida)

        codigo, _, _ = _correr_guardia(
            ["delete", "project", "123"],
            repo=repo,
            real_bin=real,
            aprobacion="h1",
        )

        assert codigo == 3, f"esperado 3, obtuvo {codigo}"


def test_comandos_libres_varios():
    """Varios comandos que no gastan pasan sin aprobación."""
    libres = [
        ["account", "status", "--json"],
        ["workspace", "list"],
        ["model", "list"],
        ["preset", "list"],
        ["voice", "list"],
        ["auth", "status"],
        ["project", "list"],
        ["folder", "list"],
        ["asset", "list"],
        ["upload", "create", "file.txt"],
        ["gpu", "list", "--json"],
        ["gpu", "job", "quote", "--gpu", "x"],
        ["soul-id", "list"],
        ["workflow", "list"],
        ["config", "get"],
        ["generate", "cost"],
        ["generate", "list"],
        ["generate", "get", "123"],
        ["generate", "wait", "123"],
    ]
    with tempfile.TemporaryDirectory() as tmp:
        repo = Path(tmp) / "repo"
        repo.mkdir(parents=True)
        for argv in libres:
            salida = Path(tmp) / f"salida_{argv[0]}.txt"
            real = _binario_echo_salida(salida)
            codigo, _, _ = _correr_guardia(argv, repo=repo, real_bin=real, aprobacion=None)
            assert codigo == 0, f"{argv}: esperado 0, obtuvo {codigo}"
            esperado = " ".join(argv)
            assert salida.read_text() == esperado, f"{argv}: salida distinta"


def test_lo_que_gasta_dentro_de_grupos_de_consulta_pide_aprobacion(tmp_path):
    salida = tmp_path / "salida.txt"
    real = _binario_echo_salida(salida)
    for argv in (["soul-id", "create"], ["workflow", "run", "x"], ["voice", "create"], ["gpu", "job", "start"], ["upscale", "x"]):
        codigo, _, error = _correr_guardia(argv, repo=tmp_path, real_bin=real)
        assert codigo == 3 and "HIGGSFIELD_APROBACION" in error, argv
    assert not salida.exists()


def test_una_aprobacion_vale_una_vez_y_reaprobar_abre_otra(tmp_path):
    ruta = tmp_path / "starseed_memory_root" / "produccion" / "higgsfield" / "aprobaciones.json"
    orden = ["generate", "seedance_2_0"]
    real = _binario_echo_salida(tmp_path / "salida.txt", codigo=9)
    ficha = {"id": "h1", "estado": "aprobada", "por": "Maggasukha", "cuando": "2026-12-24T10:00:00+00:00",
             "sha256": _sha256_argv(orden)}
    _escribir_aprobaciones(ruta, {"h1": ficha})
    correr = lambda: _correr_guardia(orden, repo=tmp_path, real_bin=real, aprobacion="h1")
    assert correr()[0] == 9  # llegó al CLI y falló: aun así cuenta como usada
    codigo, _, error = correr()
    assert codigo == 3 and "ya se usó" in error
    _escribir_aprobaciones(ruta, {"h1": dict(ficha, cuando="2026-12-24T11:00:00+00:00")})
    assert correr()[0] == 9


if __name__ == "__main__":
    pruebas = [(n, f) for n, f in sorted(globals().items()) if n.startswith("test_") and callable(f)]
    fallos = 0
    for nombre, funcion in pruebas:
        try:
            if "tmp_path" in funcion.__code__.co_varnames[:funcion.__code__.co_argcount]:
                with tempfile.TemporaryDirectory() as tmp:
                    funcion(Path(tmp))
            else:
                funcion()
            print(f"  ok   {nombre}")
        except Exception as error:
            fallos += 1
            print(f"  ROJO {nombre}: {type(error).__name__}: {error}")
    print(f"\n{len(pruebas) - fallos} passed, {fallos} failed")
    raise SystemExit(1 if fallos else 0)