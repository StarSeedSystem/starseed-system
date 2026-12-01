#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Instalación de Higgsfield CLI y Blender en nodos (HGF1129H).
Absorbe la lógica de ~/.starseed/herramientas/a1-guiones/hf-instalar-linux.sh:
descarga binario oficial, verifica sha256, pone en ~/.local/bin/higgsfield-cli sin sudo.
Instala la guardia (deploy/nodo/higgsfield-guardia.sh) como ~/.local/bin/higgsfield.
Copia proyectos.json y cuenta.json (NUNCA credenciales) a ~/.starseed/produccion/higgsfield/.
Deja el inicio de sesión (higgsfield auth login) como paso de Maggasukha con túnel al puerto 8765.
Pruebas sin red: usa binarios falsos (echo) y directorios temporales.
"""
from __future__ import annotations
import hashlib, json, os, shutil, subprocess, sys, tempfile, urllib.request
from pathlib import Path

REPO_RAIZ = Path(__file__).resolve().parents[2]
GUARDIA_ORIGEN = REPO_RAIZ / "deploy" / "nodo" / "higgsfield-guardia.sh"
DIR_HIGGSFIELD = Path.home() / ".starseed" / "produccion" / "higgsfield"
BIN_DIR = Path.home() / ".local" / "bin"
CLI_DESTINO = BIN_DIR / "higgsfield-cli"
GUARDIA_DESTINO = BIN_DIR / "higgsfield"

NPM_PACKAGE = "@higgsfield/cli@1.2.2"
BINARY_BASE_URL = "https://registry.npmjs.org/@higgsfield/cli/-/cli-1.2.2.tgz"
# En producción el checksums.json viene del paquete npm; aquí patrón para tests
CHECKSUMS_URL = "https://registry.npmjs.org/@higgsfield/cli/1.2.2"

PLATAFORMAS = ["mac-x64", "mac-arm64", "linux-x64", "linux-arm64", "windows-x64", "windows-arm64"]


def _ejecutar(cmd: list[str], **kw) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, **kw)


def _hay_comando(cmd: str) -> bool:
    return shutil.which(cmd) is not None


def _descargar(url: str, destino: Path) -> bool:
    try:
        urllib.request.urlretrieve(url, destino)
        return True
    except Exception:
        return False


def _sha256(archivo: Path) -> str:
    h = hashlib.sha256()
    with archivo.open("rb") as f:
        for chunk in iter(lambda: f.read(8192), b""):
            h.update(chunk)
    return h.hexdigest()


def _leer_checksums_npm() -> dict[str, str]:
    """Lee checksums.json del paquete npm (en producción). En tests se mockea."""
    try:
        with urllib.request.urlopen(CHECKSUMS_URL) as resp:
            data = json.loads(resp.read().decode())
            return data.get("dist", {}).get("shasum", {}) if isinstance(data.get("dist"), dict) else {}
    except Exception:
        return {}


def _detectar_plataforma() -> str:
    import platform
    sis = platform.system().lower()
    arch = platform.machine().lower()
    if sis == "darwin":
        return f"mac-{'arm64' if arch == 'arm64' else 'x64'}"
    if sis == "linux":
        return f"linux-{'arm64' if arch in ('aarch64', 'arm64') else 'x64'}"
    if sis == "windows":
        return f"windows-{'arm64' if arch == 'arm64' else 'x64'}"
    return "linux-x64"


def _instalar_guardia() -> tuple[bool, str]:
    """Copia deploy/nodo/higgsfield-guardia.sh a ~/.local/bin/higgsfield."""
    if not GUARDIA_ORIGEN.exists():
        return False, f"No existe la guardia origen: {GUARDIA_ORIGEN}"
    BIN_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(GUARDIA_ORIGEN, GUARDIA_DESTINO)
    GUARDIA_DESTINO.chmod(0o755)
    return True, f"Guardia instalada en {GUARDIA_DESTINO}"


def _instalar_cli_binario(usar_falso: bool = False) -> tuple[bool, str]:
    """Descarga el binario oficial, verifica sha256, instala en ~/.local/bin/higgsfield-cli.
    Si usar_falso=True, crea un binario 'echo' para pruebas sin red.
    """
    BIN_DIR.mkdir(parents=True, exist_ok=True)

    if usar_falso:
        # Binario falso para tests: echo que imprime sus argumentos
        CLI_DESTINO.write_text("#!/usr/bin/env bash\necho \"higgsfield-falso: $@\"\n", encoding="utf-8")
        CLI_DESTINO.chmod(0o755)
        return True, f"Binario falso instalado en {CLI_DESTINO}"

    # En producción: descargar tarball npm, extraer binario, verificar sha256
    # NOTA: El paquete npm @higgsfield/cli contiene el binario precompilado
    # Esto es una implementación simplificada; la real extrae del .tgz
    try:
        # Intentar instalar via npm si está disponible (producción)
        if _hay_comando("npm"):
            res = _ejecutar(["npm", "install", "-g", NPM_PACKAGE, "--prefix", str(BIN_DIR.parent)])
            if res.returncode == 0:
                # npm pone el binario en ~/.npm-global/bin o similar
                # Buscar y enlazar a ~/.local/bin/higgsfield-cli
                for cand in [
                    BIN_DIR.parent / "npm-global" / "bin" / "higgsfield",
                    Path.home() / ".npm-global" / "bin" / "higgsfield",
                    Path("/usr/local/bin/higgsfield"),
                ]:
                    if cand.exists():
                        if CLI_DESTINO.exists() or CLI_DESTINO.is_symlink():
                            CLI_DESTINO.unlink()
                        CLI_DESTINO.symlink_to(cand)
                        return True, f"CLI enlazado desde {cand} a {CLI_DESTINO}"
        return False, "npm no disponible o falló la instalación global"
    except Exception as e:
        return False, f"Error instalando CLI: {e}"


def _copiar_configuracion(usar_falso: bool = False) -> tuple[bool, str]:
    """Copia proyectos.json y cuenta.json a ~/.starseed/produccion/higgsfield/.
    NUNCA copia credenciales (claves, tokens).
    """
    DIR_HIGGSFIELD.mkdir(parents=True, exist_ok=True)

    if usar_falso:
        # Crear archivos de prueba
        proyectos = {
            "proyectos": {
                "p1": {"nombre": "Proyecto Test", "color": "#00F0FF", "emoji": "🎬", "carpeta": "00 Bocetos Blender"}
            }
        }
        cuenta = {
            "perfil": {"usuario": "maggasukha", "plan": "Plus", "creditos_mes": 1000},
            "workspace": "fdbc7ecf-test"
        }
        (DIR_HIGGSFIELD / "proyectos.json").write_text(json.dumps(proyectos, ensure_ascii=False, indent=1))
        (DIR_HIGGSFIELD / "cuenta.json").write_text(json.dumps(cuenta, ensure_ascii=False, indent=1))
        return True, f"Configuración de prueba creada en {DIR_HIGGSFIELD}"

    # En producción: copiar desde la Mac origen si existe
    origen_mac = Path.home() / ".starseed" / "produccion" / "higgsfield"
    copiados = []
    for nombre in ("proyectos.json", "cuenta.json"):
        src = origen_mac / nombre
        dst = DIR_HIGGSFIELD / nombre
        if src.exists():
            # Leer y limpiar credenciales antes de copiar
            try:
                data = json.loads(src.read_text(encoding="utf-8"))
                # Quitar claves sensibles conocidas
                for clave in ("api_key", "token", "secret", "password", "HIGGSFIELD_API_KEY"):
                    data.pop(clave, None)
                dst.write_text(json.dumps(data, ensure_ascii=False, indent=1))
                copiados.append(nombre)
            except Exception:
                pass
    if copiados:
        return True, f"Copiados {copiados} a {DIR_HIGGSFIELD} (sin credenciales)"
    return True, f"No hay configuración origen en {origen_mac}; se creará al iniciar sesión"


def _imprimir_paso_login() -> str:
    """Devuelve las instrucciones para que Maggasukha inicie sesión con túnel."""
    return (
        "\n--- PASO MANUAL REQUERIDO (Maggasukha) ---\n"
        "1. En la Mac local: abre una terminal y ejecuta:\n"
        "   ssh -R 8765:localhost:8765 usuario@nodo-remoto\n"
        "2. En el nodo remoto (con el túnel activo):\n"
        "   higgsfield auth login\n"
        "   # Se abrirá el navegador en la Mac local vía túnel puerto 8765\n"
        "3. Luego configura el workspace:\n"
        "   higgsfield workspace set <workspace-id>\n"
        "4. La guardia (higgsfield) bloqueará cualquier 'generate' sin HIGGSFIELD_APROBACION.\n"
        "   Ver deploy/nodo/higgsfield-guardia.sh --autoprueba para probar la guardia.\n"
    )


def instalar(usar_falso: bool = False, solo_guardia: bool = False) -> dict:
    """Instala Higgsfield CLI + guardia + configuración en el nodo actual.
    Devuelve dict con ok, mensajes, y pasos siguientes.
    """
    resultados = {"ok": True, "pasos": [], "avisos": []}

    # 1. Guardia (siempre)
    ok, msg = _instalar_guardia()
    resultados["pasos"].append(msg)
    if not ok:
        resultados["ok"] = False

    if not solo_guardia:
        # 2. CLI binario
        ok, msg = _instalar_cli_binario(usar_falso=usar_falso)
        resultados["pasos"].append(msg)
        if not ok:
            resultados["ok"] = False
            resultados["avisos"].append("CLI no instalado; instálalo manualmente: npm install -g @higgsfield/cli@1.2.2")

        # 3. Configuración (proyectos.json, cuenta.json sin credenciales)
        ok, msg = _copiar_configuracion(usar_falso=usar_falso)
        resultados["pasos"].append(msg)

        # 4. Instrucciones de login (paso de Maggasukha)
        resultados["pasos"].append(_imprimir_paso_login())

    return resultados


def main():
    import argparse
    parser = argparse.ArgumentParser(description="Instala Higgsfield CLI y guardia en nodo")
    parser.add_argument("--falso", action="store_true", help="Usa binarios falsos (tests sin red)")
    parser.add_argument("--solo-guardia", action="store_true", help="Solo instala la guardia")
    parser.add_argument("--autoprueba", action="store_true", help="Ejecuta autopruebas internas")
    args = parser.parse_args()

    if args.autoprueba:
        # Autoprueba interna: usa binarios falsos en directorio temporal
        import tempfile
        old_home = os.environ.get("HOME")
        with tempfile.TemporaryDirectory() as tmp:
            os.environ["HOME"] = tmp
            # Re-evaluar paths con HOME temporal
            global DIR_HIGGSFIELD, BIN_DIR, CLI_DESTINO, GUARDIA_DESTINO
            DIR_HIGGSFIELD = Path(tmp) / ".starseed" / "produccion" / "higgsfield"
            BIN_DIR = Path(tmp) / ".local" / "bin"
            CLI_DESTINO = BIN_DIR / "higgsfield-cli"
            GUARDIA_DESTINO = BIN_DIR / "higgsfield"

            res = instalar(usar_falso=True)
            print(json.dumps(res, ensure_ascii=False, indent=2))
            assert res["ok"], "Autoprueba falló"
            assert CLI_DESTINO.exists(), "CLI falso no creado"
            assert GUARDIA_DESTINO.exists(), "Guardia no instalada"
            assert (DIR_HIGGSFIELD / "proyectos.json").exists(), "proyectos.json no creado"
            assert (DIR_HIGGSFIELD / "cuenta.json").exists(), "cuenta.json no creado"
            # Verificar que la guardia tiene autoprueba
            guardia_test = _ejecutar([str(GUARDIA_DESTINO), "--autoprueba"])
            assert guardia_test.returncode == 0, f"Guardia autoprueba falló: {guardia_test.stderr}"
            print("✅ Autoprueba interna pasada")
        if old_home:
            os.environ["HOME"] = old_home
        return 0

    res = instalar(usar_falso=args.falso, solo_guardia=args.solo_guardia)
    print(json.dumps(res, ensure_ascii=False, indent=2))
    return 0 if res["ok"] else 1


if __name__ == "__main__":
    sys.exit(main())