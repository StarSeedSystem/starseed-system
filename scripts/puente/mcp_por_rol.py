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

# URL pública de cada MCP de la tanda 1213 o comando npx si no la hay.
_TRANSPORTE = "chrome-devtools-mcp=npx chrome-devtools-mcp@latest,playwright-mcp=npx @playwright/mcp@latest,context7=https://mcp.context7.com/mcp,supabase=https://mcp.supabase.com/mcp,n8n-mcp=npx n8n-mcp,codebase-memory-mcp=npx codebase-memory-mcp,code-graph-rag=npx code-graph-rag,claude-context=npx claude-context,code-review-graph=npx code-review-graph,servers=npx @modelcontextprotocol/server-sequential-thinking"
TRANSPORTE: dict[str, str] = dict(par.split("=", 1) for par in _TRANSPORTE.split(","))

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
    """Errores de la configuración: faltan motivos o hay un MCP bloqueado."""
    errores: list[str] = []
    for papel, datos in cfg.get("papeles", {}).items():
        lista = datos.get("mcp", []) if isinstance(datos, dict) else []
        for m in lista:
            nombre = m.get("nombre", "?")
            if not str(m.get("motivo", "")).strip():
                errores.append(f"{papel}/{nombre}: falta el motivo")
            if m.get("repo") in BLOQUEADOS_SIN_MAGGASUKHA:
                errores.append(f"{papel}: {m['repo']} sin la palabra de Maggasukha")
    return errores

def _entrada(nombre: str) -> dict:
    dest = TRANSPORTE.get(nombre, "")
    if dest.startswith("http"):
        return {"url": dest}
    cmd, _, resto = dest.partition(" ")
    return {"command": cmd, "args": resto.split()} if cmd else {}

def fragmento_claude(cfg: dict, papel: str) -> dict:
    """Fragmento para Claude Code: clave mcpServers."""
    return {"mcpServers": {m["nombre"]: _entrada(m["nombre"])
                           for m in mcp_de_papel(cfg, papel)}}

def fragmento_opencode(cfg: dict, papel: str) -> dict:
    """Fragmento para opencode: clave mcp con type remote/local."""
    mcp: dict = {}
    for m in mcp_de_papel(cfg, papel):
        e = _entrada(m["nombre"])
        mcp[m["nombre"]] = ({"type": "remote", "url": e["url"], "enabled": True}
                            if "url" in e else
                            {"type": "local", "command": e.get("command", ""),
                             "args": e.get("args", []), "enabled": True})
    return {"mcp": mcp}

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

def main() -> int:
    """En seco imprime el fragmento; --aplicar lo escribe fusionando."""
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("papel", choices=PAPELES)
    ap.add_argument("--ide", choices=["claude", "opencode"], default="claude")
    ap.add_argument("--config", type=Path, default=CONFIG_DEFECTO); ap.add_argument("--destino", type=Path)
    ap.add_argument("--aplicar", action="store_true", help="fusiona en el destino")
    args = ap.parse_args()

    cfg = cargar_papeles(args.config)
    if errores := validar(cfg):
        print("Configuración no válida:\n" + "\n".join(f"- {e}" for e in errores), file=sys.stderr)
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
    destino.parent.mkdir(parents=True, exist_ok=True); destino.write_text(json.dumps(fusionar(existente, fragmento, clave), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Fusionado en {destino} sin borrar lo que ya había")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())
