"""TPR1201B · Funciones puras de capturas OS (versión Python para tests)."""
import re
import unicodedata
import os
from pathlib import PurePosixPath
from typing import Any


class _Path:
    @staticmethod
    def join(*args: str) -> str:
        return os.path.join(*args)

    @staticmethod
    def dirname(path: str) -> str:
        return os.path.dirname(path)

    class posix:
        @staticmethod
        def join(*args: str) -> str:
            return PurePosixPath(*args).as_posix()


Path = _Path
fs = type("_FS", (), {"mkdirSync": lambda *a, **k: None})()
chromium = None
WIDTH = 1920
HEIGHT = 1080


def seguro(nombre: str | None) -> str:
    """Sanitiza un nombre para uso como nombre de archivo."""
    if not nombre:
        return "captura"
    s = str(nombre)
    s = unicodedata.normalize("NFKD", s)
    s = re.sub(r"[^\w.\-]+", "_", s)
    s = re.sub(r"^_+|_+$", "", s)
    s = s[:80]
    return s or "captura"


def rutas_pantallas() -> dict[str, str]:
    """Devuelve el mapa de rutas de pantallas conocidas."""
    return {
        "Dashboard principal": "/dashboard",
        "Network feed": "/network",
        "Hub de comunidades": "/hub",
        "Biblioteca": "/library",
        "Perfil de usuario": "/profile/test-user",
        "Agentes IA": "/agent",
        "Red Mesh 3D": "/red-mesh",
        "Trinity Dock": "/dashboard",
        "Conexiones": "/conexiones",
        "Configuracion": "/agent?tab=settings",
    }


def resolver_destino(captura: dict[str, Any], mapa: dict[str, str]) -> str:
    """Resuelve el destino de una captura."""
    p = str(captura.get("pantalla") or "").strip()
    if not p:
        return "/"
    if p.startswith("http://") or p.startswith("https://") or p.startswith("/"):
        return p
    return mapa.get(p, "/" + seguro(p).lower().replace("_", "-"))


async def capturar_una(
    page: Any,
    captura: dict[str, Any],
    idx: int,
    out: str,
    base_url: str,
    mapa: dict[str, str],
) -> dict[str, Any]:
    """Captura una pantalla individual (versión mockeable para tests)."""
    escena = seguro(captura.get("escena") or f"esc{str(idx + 1).zfill(2)}")
    nombre = seguro(captura.get("pantalla") or f"pantalla-{idx + 1}")
    archivo = f"{escena}_{nombre}.png"
    destino = resolver_destino(captura, mapa)
    url = destino if destino.startswith("http") else f"{base_url.rstrip('/')}/{destino.lstrip('/')}"
    espera = max(0, min(int(captura.get("espera_ms") or 1500), 15000))

    try:
        await page.goto(url, {"waitUntil": "domcontentloaded", "timeout": 30000})
        await page.wait_for_timeout(espera)
        if captura.get("selector"):
            loc = page.locator(str(captura["selector"]))
            if await loc.count():
                await loc.scroll_into_view_if_needed()
        ruta_png = Path.join(out, "screenshots", archivo)
        Path.dirname(ruta_png)
        fs.mkdirSync(Path.dirname(ruta_png), recursive=True)
        await page.screenshot({"path": ruta_png, "fullPage": False})
        return {
            "pantalla": captura.get("pantalla"),
            "accion": captura.get("accion", ""),
            "escena": captura.get("escena", ""),
            "archivo": Path.posix.join("screenshots", archivo),
            "url": url,
            "estado": "exitoso",
        }
    except Exception as error:
        return {
            "pantalla": captura.get("pantalla"),
            "accion": captura.get("accion", ""),
            "escena": captura.get("escena", ""),
            "archivo": None,
            "url": url,
            "estado": "error",
            "error": str(getattr(error, "message", error))[:300],
        }


async def main():
    """Función principal para captura en lote (versión simplificada para tests)."""
    import sys
    import json
    from pathlib import Path as PathLib

    arg_idx = sys.argv.index("--json") if "--json" in sys.argv else -1
    payload = json.loads(sys.argv[arg_idx + 1]) if arg_idx >= 0 else {}
    capturas = payload.get("capturas", []) if isinstance(payload.get("capturas"), list) else []
    out = PathLib(payload.get("out") or "capturas-os").resolve()
    base_url = str(payload.get("base_url") or "https://starseed-os.vercel.app")

    out.joinpath("screenshots").mkdir(parents=True, exist_ok=True)
    out.joinpath("videos").mkdir(parents=True, exist_ok=True)

    browser = None
    resultados = []
    try:
        browser = await chromium.launch(headless=True)
        context = await browser.new_context(
            viewport={"width": WIDTH, "height": HEIGHT},
            record_video={"dir": str(out / "videos"), "size": {"width": WIDTH, "height": HEIGHT}},
        )
        page = await context.new_page()
        mapa = rutas_pantallas()
        for i, cap in enumerate(capturas):
            resultados.append(await capturar_una(page, cap or {}, i, str(out), base_url, mapa))
        await context.close()
    except Exception as error:
        if not resultados:
            for c in capturas:
                resultados.append({
                    "pantalla": c.get("pantalla"),
                    "accion": c.get("accion", ""),
                    "escena": c.get("escena", ""),
                    "archivo": None,
                    "estado": "error",
                    "error": str(getattr(error, "message", error))[:300],
                })
    finally:
        if browser:
            try:
                await browser.close()
            except Exception:
                pass

    resumen = {
        "total": len(resultados),
        "exitosos": sum(1 for r in resultados if r.get("estado") == "exitoso"),
        "errores": sum(1 for r in resultados if r.get("estado") == "error"),
        "capturas": resultados,
        "salida": str(out),
    }
    out.joinpath("resumen.json").write_text(json.dumps(resumen, indent=2))
    print(json.dumps(resumen))