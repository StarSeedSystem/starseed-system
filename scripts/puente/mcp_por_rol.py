# -*- coding: utf-8 -*-
"""MCP por rol (LIB1213E): genera el fragmento de configuración por IDE.
En seco por defecto; --aplicar fusiona sin borrar lo que ya hubiera.
Nunca escribe claves: solo nombres, URLs públicas o comandos npx sin secretos.
"""

import argparse, json, sys
from pathlib import Path  # noqa: E402

RAIZ = Path(__file__).resolve().parents[2]
CONFIG_DEFECTO = RAIZ / "config" / "mcp-por-rol-1213.json"

PAPELES = ("escritor", "revisor", "director_audiovisual", "investigacion",
           "alcance", "hermes")
BLOQUEADOS_SIN_MAGGASUKHA = ("stripe/ai",)
# MCPs prohibidos en cualquier papel (solo en solo_con_palabra_de_maggasukha)
MCPS_PROHIBIDOS_EN_PAPEL = ("supabase", "stripe/ai", "claude-context", "code-graph-rag")
# Paquetes verificados con versión exacta y repo_verificado
PAQUETES_VERIFICADOS: dict[str, dict[str, str]] = {
    "context7": {"paquete": "context7", "version": "upstream", "repo_verificado": "upstash/context7"},
    "chrome-devtools-mcp": {"paquete": "chrome-devtools-mcp", "version": "1.16.0", "repo_verificado": "ChromeDevTools/chrome-devtools-mcp"},
    "playwright-mcp": {"paquete": "@playwright/mcp", "version": "0.0.87", "repo_verificado": "microsoft/playwright-mcp"},
    "n8n-mcp": {"paquete": "n8n-mcp", "version": "2.107.0", "repo_verificado": "czlonkowski/n8n-mcp"},
    "codebase-memory-mcp": {"paquete": "codebase-memory-mcp", "version": "0.13.0", "repo_verificado": "DeusData/codebase-memory-mcp"},
    "code-review-graph": {"paquete": "code-review-graph", "version": "2.4.0", "repo_verificado": "tirth8205/code-review-graph"},
    "servers": {"paquete": "@modelcontextprotocol/server-sequential-thinking", "version": "2.2.1", "repo_verificado": "modelcontextprotocol/servers"},
}

# URL pública de cada MCP de la tanda 1213 o comando npx/uvx si no la hay.
# Solo paquetes verificados con versión fija (sin @latest).
_TRANSPORTE = (
    "chrome-devtools-mcp=npx -y chrome-devtools-mcp@1.16.0,"
    "playwright-mcp=npx -y @playwright/mcp@0.0.87,"
    "context7=https://mcp.context7.com/mcp,"
    "n8n-mcp=npx -y n8n-mcp@2.107.0,"
    "codebase-memory-mcp=npx -y codebase-memory-mcp@0.13.0,"
    "code-review-graph=uvx code-review-graph==2.4.0 serve,"
    "servers=npx -y @modelcontextprotocol/server-sequential-thinking@2.2.1"
)
TRANSPORTE: dict[str, str] = dict((par.split("=", 1)[0], par.split("=", 1)[1]) for par in _TRANSPORTE.split(","))

def cargar_papeles(ruta: Path = CONFIG_DEFECTO) -> dict:
    """Lee config/mcp-por-rol-1213.json; si falta, devuelve papeles vacíos."""
    try:
        datos = json.loads(Path(ruta).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {"papeles": {}}
    ok = isinstance(datos, dict) and isinstance(datos.get("papeles"), dict)
    return datos if ok else {"papeles": {}}

def mcp_de_papel(cfg: dict, papel: str) -> list[dict]:
    """La lista de MCP de un papel (vacía si el papel no existe)."""
    datos = cfg.get("papeles", {}).get(papel, {})
    return list(datos.get("mcp", [])) if isinstance(datos, dict) else []

def papeles_de_mcp(cfg: dict, nombre: str) -> list[str]:
    """En qué papeles aparece un MCP por su nombre de servidor."""
    return [p for p in cfg.get("papeles", {})
            if any(m.get("nombre") == nombre for m in mcp_de_papel(cfg, p))]

def validar(cfg: dict) -> list[str]:
    """Errores de la configuración: faltan motivos, MCP bloqueado, o reglas de transporte."""
    errores: list[str] = []
    for papel, datos in cfg.get("papeles", {}).items():
        lista = datos.get("mcp", []) if isinstance(datos, dict) else []
        for m in lista:
            nombre = m.get("nombre", "?")
            if not str(m.get("motivo", "")).strip():
                errores.append(f"{papel}/{nombre}: falta el motivo")
            if m.get("repo") in BLOQUEADOS_SIN_MAGGASUKHA:
                errores.append(f"{papel}: {m['repo']} sin la palabra de Maggasukha")
            # MCP prohibido en cualquier papel
            if nombre in MCPS_PROHIBIDOS_EN_PAPEL:
                errores.append(f"{papel}: {nombre} no va en ningún papel (solo en solo_con_palabra_de_maggasukha)")
            # Debe tener transporte definido
            if nombre not in TRANSPORTE:
                errores.append(f"{papel}/{nombre}: sin entrada en TRANSPORTE verificado")
            # Debe tener paquete, version, repo_verificado
            for campo in ("paquete", "version", "repo_verificado"):
                if campo not in m:
                    errores.append(f"{papel}/{nombre}: falta campo '{campo}'")
            # repo_verificado debe coincidir con repo
            if m.get("repo_verificado") != m.get("repo"):
                errores.append(f"{papel}/{nombre}: repo_verificado ({m.get('repo_verificado')}) no coincide con repo ({m.get('repo')})")
            # paquete/version deben coincidir con PAQUETES_VERIFICADOS
            verif = PAQUETES_VERIFICADOS.get(nombre)
            if verif:
                if m.get("paquete") != verif["paquete"]:
                    errores.append(f"{papel}/{nombre}: paquete ({m.get('paquete')}) no coincide con verificado ({verif['paquete']})")
                if m.get("version") != verif["version"]:
                    errores.append(f"{papel}/{nombre}: version ({m.get('version')}) no coincide con verificada ({verif['version']})")
                if m.get("repo_verificado") != verif["repo_verificado"]:
                    errores.append(f"{papel}/{nombre}: repo_verificado ({m.get('repo_verificado')}) no coincide con verificado ({verif['repo_verificado']})")
    # Verificar que TRANSPORTE no usa @latest y solo paquetes verificados
    for nombre, cmd in TRANSPORTE.items():
        if "@latest" in cmd:
            errores.append(f"TRANSPORTE/{nombre}: usa @latest (prohibido)")
        if nombre not in PAQUETES_VERIFICADOS:
            errores.append(f"TRANSPORTE/{nombre}: no está en PAQUETES_VERIFICADOS")
    return errores

def _entrada(nombre: str) -> dict:
    dest = TRANSPORTE.get(nombre, "")
    if dest.startswith("http"):
        return {"url": dest}
    # Para local: command como lista [ejecutable, *args], sin clave "args"
    partes = dest.split()
    return {"command": partes} if partes else {}

def _entrada_claude(nombre: str) -> dict:
    """Entrada para Claude Code: command (str) + args (list)."""
    dest = TRANSPORTE.get(nombre, "")
    if dest.startswith("http"):
        return {"url": dest}
    partes = dest.split()
    if not partes:
        return {}
    return {"command": partes[0], "args": partes[1:]}


def fragmento_claude(cfg: dict, papel: str) -> dict:
    """Fragmento para Claude Code: clave mcpServers. command=texto, args=lista."""
    return {"mcpServers": {m["nombre"]: _entrada_claude(m["nombre"])
                           for m in mcp_de_papel(cfg, papel)}}

def fragmento_opencode(cfg: dict, papel: str) -> dict:
    """Fragmento para opencode: clave mcp con type remote/local. command es lista, sin args."""
    mcp: dict = {}
    for m in mcp_de_papel(cfg, papel):
        e = _entrada(m["nombre"])
        if "url" in e:
            mcp[m["nombre"]] = {"type": "remote", "url": e["url"], "enabled": True}
        else:
            mcp[m["nombre"]] = {"type": "local", "command": e.get("command", []), "enabled": True}
    return {"mcp": mcp}

CARPETA_PAPELES_DEFECTO = Path.home() / ".starseed" / "opencode-papeles"
SCHEMA_OPENCODE = "https://opencode.ai/config.json"


def documento_papel_opencode(cfg: dict, papel: str) -> dict:
    """Documento opencode de un solo papel: { $schema, mcp: {nombre: {type, command|url, enabled}} }."""
    return {"$schema": SCHEMA_OPENCODE, "mcp": fragmento_opencode(cfg, papel).get("mcp", {})}


def generar_papeles(cfg: dict, carpeta: Path = CARPETA_PAPELES_DEFECTO, aplicar: bool = False) -> list[tuple[str, str, bool]]:
    """Escribe (o avisa de) un <papel>.json por papel con el fragmento opencode.
    Devuelve [(papel, ruta, escrito)]. Nunca toca la configuracion global."""
    resultados: list[tuple[str, str, bool]] = []
    for papel in PAPELES:
        documento = documento_papel_opencode(cfg, papel)
        ruta = carpeta / (papel + ".json")
        escrito = False
        if aplicar:
            carpeta.mkdir(parents=True, exist_ok=True)
            ruta.write_text(json.dumps(documento, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
            escrito = True
        resultados.append((papel, str(ruta), escrito))
    return resultados


def fusionar(existente: dict, fragmento: dict, clave: str) -> dict:
    """Fusiona el fragmento en el dict existente sin borrar lo que ya hubiera."""
    salida = dict(existente)
    previo = salida.get(clave)
    fusion = {str(k): v for k, v in previo.items()} if isinstance(previo, dict) else {}
    fusion.update(fragmento.get(clave, {}))
    salida[clave] = fusion
    return salida

def _fragmento(cfg: dict, papel: str, ide: str) -> tuple[dict, str]:
    if ide == "opencode":
        return fragmento_opencode(cfg, papel), "mcp"
    return fragmento_claude(cfg, papel), "mcpServers"

def _fusionar_opencode(existente: dict, fragmento: dict) -> tuple[dict, list[str]]:
    """Fusiona para opencode: preserva ajenos, no pisa mismo nombre con config distinta, avisa."""
    avisos: list[str] = []
    salida = dict(existente)
    mcp_existente = salida.get("mcp", {})
    if not isinstance(mcp_existente, dict):
        mcp_existente = {}
    mcp_nuevo = fragmento.get("mcp", {})
    for nombre, conf_nueva in mcp_nuevo.items():
        if nombre in mcp_existente:
            if mcp_existente[nombre] != conf_nueva:
                avisos.append(f"opencode: '{nombre}' ya existe con configuración distinta; se conserva la existente")
                continue
        mcp_existente[nombre] = conf_nueva
    salida["mcp"] = mcp_existente
    return salida, avisos


def main() -> int:
    """En seco imprime el fragmento; --aplicar lo escribe fusionando (con backup y sin pisar).
    Con --generar-papeles escribe un <papel>.json por papel en --carpeta (opencode), sin tocar la global."""
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("papel", choices=PAPELES, nargs="?", default=None)
    ap.add_argument("--ide", choices=["claude", "opencode"], default="claude")
    ap.add_argument("--config", type=Path, default=CONFIG_DEFECTO); ap.add_argument("--destino", type=Path)
    ap.add_argument("--aplicar", action="store_true", help="fusiona/escribe en el destino")
    ap.add_argument("--generar-papeles", action="store_true", help="escribe un <papel>.json por papel en --carpeta (opencode)")
    ap.add_argument("--carpeta", type=Path, default=CARPETA_PAPELES_DEFECTO, help="carpeta de destino de los papeles opencode")
    args = ap.parse_args()

    cfg = cargar_papeles(args.config)
    if errores := validar(cfg):
        print("Configuración no válida:\n" + "\n".join(f"- {e}" for e in errores), file=sys.stderr)
        return 1

    if args.generar_papeles:
        for papel, ruta, escrito in generar_papeles(cfg, args.carpeta, args.aplicar):
            if escrito:
                print(f"Escrito {ruta}")
            else:
                print(f"[seco] {ruta} (usa --aplicar para escribir)")
        return 0

    if args.papel is None:
        print("Falta el papel (escritor | revisor | director_audiovisual | investigacion | alcance | hermes)", file=sys.stderr)
        return 1

    fragmento, clave = _fragmento(cfg, args.papel, args.ide)
    if not args.aplicar:
        print(json.dumps(fragmento, ensure_ascii=False, indent=2))
        return 0

    destino = args.destino or (Path.home() / ".claude.json" if args.ide == "claude" else Path.home() / ".config" / "opencode" / "opencode.json")
    existente: dict = {}
    if destino.exists():
        try:
            leido = json.loads(destino.read_text(encoding="utf-8"))
            existente = leido if isinstance(leido, dict) else {}
        except ValueError:
            existente = {}

    # Backup antes de escribir
    from datetime import datetime
    backup = destino.with_name(destino.name + f".bak-{datetime.now().strftime('%Y%m%d-%H%M%S')}")
    import shutil
    shutil.copy2(destino, backup) if destino.exists() else None

    if args.ide == "opencode":
        fusionado, avisos = _fusionar_opencode(existente, fragmento)
        for aviso in avisos:
            print(aviso, file=sys.stderr)
    else:
        fusionado = fusionar(existente, fragmento, clave)

    destino.parent.mkdir(parents=True, exist_ok=True)
    destino.write_text(json.dumps(fusionado, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Fusionado en {destino} sin borrar lo que ya había (backup: {backup.name})")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
