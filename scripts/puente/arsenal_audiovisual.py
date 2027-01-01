#!/usr/bin/env python3
"""Arsenal audiovisual de MetaGenesis (ARS1205) · registro único de las herramientas instaladas el 2026-12-05.

Fuente de verdad para directores y agentes (Claude, Antigravity/Gemini, Codex, Hermes, enjambre, taller):
qué es cada herramienta, en qué nodo corre, cómo se invoca, su licencia o restricción y en qué etapas sirve.
Contrato: architecture/arsenal-audiovisual-1205.md · Librería: config/repos-libreria-1205.json.

CLI: arsenal_audiovisual.py --estado | --etapa 04 | --json
"""
import glob, json, os, sys

H = os.path.expanduser("~")
R = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ARS = os.path.join(H, ".starseed", "arsenal")
HRV = os.path.join(H, "StarSeed-almacen", "arsenal", "repos-1224")  # herramientas_1224.py
PY = os.path.join(H, ".starseed", "venvs", "estudio", "bin", "python")
PYT = "~/.starseed/venvs/estudio/bin/python"  # forma para textos (sin rutas personales)

# etapas: 00–03 preproducción y guion · 04 bocetos v2 · 05 referencias · 06 assets · 07 Higgsfield · 08 montaje · 09 redes · ps · ida (#14)
ARSENAL = [
    {"id": "lemo-opuscar", "nombre": "Lemo-Opuscar", "repo": "lemomo-ai/lemo-opuscar", "tipo": "skill",
     "licencia": "código MIT · STYLE.md y guías CC BY-NC 4.0 con permiso para películas propias (también comerciales); no redistribuir las guías",
     "nodos": ["mac"], "ruta": ARS + "/skills/lemo-opuscar",
     "como": "skill «lemo-opuscar» (Claude Code, Antigravity, Codex, Hermes); 99 estilos de cine hechos en código; LIB=~/lemo-opuscar",
     "exige": [H + "/Library/Caches/ms-playwright/chromium_headless_shell-*"],
     "etapas": ["02", "03", "04", "ida", "09"]},
    {"id": "manim", "nombre": "Manim Community", "repo": "ManimCommunity/manim", "tipo": "python", "licencia": "MIT",
     "nodos": ["mac"], "ruta": PY, "como": PYT + " -m manim -qh escena.py Clase (diagramas, datos y explicaciones animadas)",
     "etapas": ["02", "04", "08", "ida"]},
    {"id": "pixelfx", "nombre": "pixelfx", "repo": "patch-gg/pixelfx", "tipo": "skill", "licencia": "MIT (fuente Patch Pixel excluida)",
     "nodos": ["mac", "maggabox"], "ruta": ARS + "/skills/pixelfx",
     "como": "skill «pixelfx»; cd ~/.starseed/arsenal/skills/pixelfx && node tools/render.mjs <categoria>/<efecto> [--sheet] (244 efectos pixel art)",
     "etapas": ["04", "06", "09", "ida"]},
    {"id": "librosa", "nombre": "librosa", "repo": "librosa/librosa", "tipo": "python", "licencia": "ISC",
     "nodos": ["mac", "maggabox"], "ruta": PY,
     "como": PYT + " scripts/arsenal/ritmo_librosa.py pista.mp3 --salida mapa.json --fps 24 (tempo, pulsos, secciones, rejilla de cortes)",
     "etapas": ["04", "08", "09", "ps"]},
    {"id": "video-shotcraft", "nombre": "Video ShotCraft", "repo": "Vincentwei1021/video-shotcraft", "tipo": "skill",
     "licencia": "Apache-2.0 · Remotion pide licencia a empresas (gratis a personas y equipos pequeños) · créditos de Freesound",
     "nodos": ["mac"], "ruta": ARS + "/skills/video-shotcraft",
     "como": "skill «video-shotcraft»: 124 recetas de plano, plantilla Ink Press, sincronía al ritmo (Remotion)",
     "exige": [ARS + "/skills/video-shotcraft/template/node_modules/remotion"],
     "etapas": ["02", "03", "07", "08", "09"]},
    {"id": "blender-mcp", "nombre": "MCP for Blender", "repo": "ahujasid/mcp-for-blender", "tipo": "mcp", "licencia": "GPL-3.0 (telemetría apagada)", "aviso": "sin usar sus generate_* ni render_cloud: salen a servicios externos",
     "nodos": ["mac"], "ruta": H + "/Library/Application Support/Blender/5.2/scripts/addons/blender_mcp.py",
     "como": "MCP «blender» en Claude Code, Antigravity, Codex y Hermes (uvx mcp-for-blender); Blender abierto → N → MCP → Start MCP Server (puerto 9876). Guarda antes de execute_blender_code",
     "etapas": ["04", "06", "03", "ida"]},
    {"id": "react-three-rapier", "nombre": "React Three Rapier", "repo": "pmndrs/react-three-rapier", "tipo": "npm", "licencia": "MIT",
     "nodos": ["mac"], "ruta": ARS + "/estudio-r3f/node_modules/@react-three/rapier",
     "como": "~/.starseed/arsenal/estudio-r3f (react 19, @react-three/fiber 9, drei, @react-three/rapier 2): físicas para escenas 3D web, HyperFrames (adaptador Three.js) y lienzos del OS",
     "etapas": ["04", "06", "ida"]},
    {"id": "rough-cut", "nombre": "Rough Cut", "repo": "matt-j-penny/rough-cut", "tipo": "skill", "licencia": "sin licencia declarada (uso interno)",
     "nodos": ["mac"], "ruta": ARS + "/skills/rough-cut",
     "como": "skill «rough-cut»: primer corte de A-roll (tomas malas, silencios) desde transcripción por palabra; usa scripts/arsenal/transcribir_local.py (whisper.cpp local, gratis) en vez de Deepgram",
     "etapas": ["08"]},
    {"id": "transcribir-local", "nombre": "Transcripción local (whisper.cpp)", "repo": "ggerganov/whisper.cpp", "tipo": "python", "licencia": "MIT",
     "nodos": ["mac"], "ruta": os.path.join(R, "scripts", "arsenal", "transcribir_local.py"),
     "como": PYT + " scripts/arsenal/transcribir_local.py entrada.mp4 --salida salida (JSON por palabra compatible Deepgram + SRT/VTT; modelo ggml en ~/.starseed/arsenal/modelos/whisper; si falta, avisa sin descargar)",
     "exige": [("/opt/homebrew/bin/whisper-cli", ARS + "/whisper.cpp/build/bin/whisper-cli"),
               ARS + "/modelos/whisper/ggml-*.bin"],
     "etapas": ["08"]},
    {"id": "free-b-roll", "nombre": "Free B-Roll", "repo": "matt-j-penny/free-b-roll", "tipo": "skill", "licencia": "sin licencia declarada (uso interno)",
     "nodos": ["mac", "maggabox"], "ruta": ARS + "/skills/b-roll",
     "como": "skill «b-roll»: Pixabay y Unsplash con clave puesta (05-12); Pexels pendiente: su API tiene pausada la emisión de claves nuevas, se reintenta más adelante y la skill salta la fuente sin clave; registra licencias en broll/SOURCES.md",
     "etapas": ["05", "06", "08"]},
    {"id": "motion-graphics-catalogo", "nombre": "Motion Graphics (catálogo)", "repo": "matt-j-penny/motion-graphics", "tipo": "skill",
     "licencia": "sin licencia declarada (uso interno)", "nodos": ["mac"], "ruta": ARS + "/skills/motion-graphics",
     "como": "skill «motion-graphics-catalogo»: elige el repo de motion graphics adecuado; no instala nada sin el visto bueno del director (por defecto HyperFrames)",
     "etapas": ["02", "04", "09", "ida"]},
    {"id": "storyboard", "nombre": "Storyboard", "repo": "matt-j-penny/storyboard", "tipo": "skill", "licencia": "sin licencia declarada (uso interno)",
     "nodos": ["mac"], "ruta": ARS + "/skills/storyboard",
     "como": "skill «storyboard»: guion gráfico de cuadros fijos con Aceptar/Revisar/Nueva idea (revise.py gasta créditos de Claude); transcripción local con scripts/arsenal/transcribir_local.py (whisper.cpp, sin Deepgram)",
     "etapas": ["02", "04"]},
    {"id": "reverse-any-video", "nombre": "Reverse Any Video", "repo": "heygen-com/hyperframes (skills/reverse-any-video)", "tipo": "skill",
     "licencia": "función Pro de HyperFrames: cuenta HeyGen y créditos; solo con aprobación de Maggasukha", "aviso": "DE PAGO, pide aprobación",
     "nodos": ["mac"], "ruta": H + "/.claude/plugins/marketplaces/hyperframes/skills/reverse-any-video",
     "como": "skill «reverse-any-video»: desglosa un vídeo de referencia en proyecto HyperFrames editable (planos, ritmo, estilo)",
     "etapas": ["05", "02"]},
    {"id": "openscreen", "nombre": "OpenScreen", "repo": "getopenscreen/openscreen", "tipo": "app+mcp", "licencia": "MIT",
     "nodos": ["mac"], "ruta": "/Applications/Openscreen.app",
     "como": "app + MCP «openscreen» (64 herramientas: grabar, zoom automático, cursor, subtítulos, exportar) y skills openscreen-*; requiere permiso de Grabación de pantalla",
     "etapas": ["08", "09"]},
    {"id": "gaze-correction", "nombre": "Gaze Correction", "repo": "WangWilly/gaze-correction", "tipo": "modelo",
     "licencia": "SIN LICENCIA (todos los derechos reservados) · TensorFlow 1.8 + CUDA 9 + Windows: no activable",
     "nodos": [], "ruta": "", "como": "solo archivado en la Maggabox para estudio; no se usa en producción",
     "etapas": []},
    {"id": "robust-video-matting", "nombre": "Robust Video Matting", "repo": "PeterL1n/RobustVideoMatting", "tipo": "modelo", "licencia": "GPL-3.0",
     "nodos": ["mac", "maggabox"], "ruta": ARS + "/modelos/rvm/rvm_mobilenetv3_fp32.onnx",
     "como": PYT + " scripts/arsenal/rvm_matting.py entrada.mp4 salida.mov --fondo transparente|verde|#RRGGBB|fondo.png (personas, sin pantalla verde; ONNX CoreML/CPU)",
     "etapas": ["06", "08"]},
    {"id": "mmaudio", "nombre": "MMAudio", "repo": "hkchengrex/MMAudio", "tipo": "modelo",
     "licencia": "código MIT · PESOS CC BY-NC 4.0: solo bocetos y previz no comerciales",
     "nodos": [], "ruta": "", "como": "efectos sincronizados a vídeo: pendiente de nodo con ≥ 8 GB libres (small_16k ~3,5 GB); hasta entonces SFX con Freesound CC0 (sfx-source.py de ShotCraft) o ElevenLabs/Higgsfield con aprobación",
     "etapas": ["08"]},
    {"id": "ace-step", "nombre": "ACE-Step 1.5", "repo": "ACE-Music/ACE-Step (v1) · ACE-Music/ACE-Step-1.5 · ACE-Music/acestep.cpp", "tipo": "modelo",
     "licencia": "MIT", "nodos": ["mac"], "ruta": ARS + "/acestep.cpp/build/ace-synth",
     "como": "scripts/arsenal/musica_ace.sh \"estilo\" salida.mp3 60 90 \"D major\" (instrumental, Metal; modelos GGUF desde la Maggabox bajo demanda)",
     "etapas": ["08", "09", "ps"]},
    # HRV1224 · las del vídeo «10 Free GitHub Repos» que ya vivían en MetaGenesis sin figurar aquí, y las nuevas
    {"id": "hyperframes", "nombre": "HyperFrames", "repo": "heygen-com/hyperframes", "tipo": "skill", "licencia": "Apache-2.0",
     "nodos": ["mac", "maggabox", "a1"], "ruta": os.path.join(R, "vendor", "habilidades", "hyperframes"),
     "como": "skill «hyperframes» (vendor/habilidades/hyperframes): vídeo y animación desde HTML, sin créditos; el avatar de HeyGen es de pago y pide aprobación",
     "etapas": ["04", "08", "09", "ida"]},
    {"id": "diagram-design", "nombre": "Diagram Design", "repo": "cathrynlavery/diagram-design", "tipo": "skill", "licencia": "MIT",
     "nodos": ["mac", "maggabox", "a1"], "ruta": os.path.join(R, "vendor", "habilidades", "diagram-design"),
     "como": "skill «diagram-design» (vendor/habilidades/diagram-design): diagramas editoriales en HTML y SVG con la marca, para explicar el sistema",
     "etapas": ["02", "03", "04", "09"]},
    {"id": "last30days", "nombre": "last30days", "repo": "mvanhorn/last30days-skill", "tipo": "skill", "licencia": "MIT",
     "nodos": ["mac", "maggabox", "a1"], "ruta": os.path.join(HRV, "mvanhorn__last30days-skill", "skills", "last30days"),
     "como": "skill «last30days»: qué se comenta de un tema en el último mes (Reddit, Hacker News, YouTube); alimenta la síntesis de diseño",
     "etapas": ["01", "02", "09"]},
    {"id": "anthropic-skills", "nombre": "Skills de Anthropic", "repo": "anthropics/skills", "tipo": "skill", "licencia": "Apache-2.0 en las diez elegidas",
     "nodos": ["mac", "maggabox", "a1"], "ruta": os.path.join(HRV, "anthropics__skills", "skills"),
     "como": "skills «canvas-design», «theme-factory», «algorithmic-art» y «web-artifacts-builder»: carteles, temas, arte generativo y piezas web",
     "etapas": ["02", "03", "06", "09"]},
]


def para_etapa(etapa):
    e = str(etapa)[:2] if str(etapa)[:2].isdigit() else str(etapa)
    return [h for h in ARSENAL if e in h["etapas"]]


def falta(h):
    """Lo que le falta a una herramienta para funcionar EN ESTA máquina; [] si está lista. Que exista su carpeta no basta:
    el 24-12 tres figuraban instaladas y no podían correr (sin navegador, sin dependencias, sin modelo)."""
    # en `exige`, una tupla son alternativas: con una basta
    grupos = [h["ruta"]] + list(h.get("exige") or [])
    return [g if isinstance(g, str) else g[-1] for g in grupos
            if not any(r and glob.glob(r) for r in ([g] if isinstance(g, str) else g))]


def _aqui_vive():
    return sys.platform == "darwin" and os.path.isdir(ARS)


def texto_para_etapa(etapa, limite=1800):
    """Lo que un director puede usar en la etapa. Corta por herramienta entera y nombra las que no caben; calla las que no
    corren en ningún nodo y, donde vive el arsenal, dice cuáles no están listas."""
    hs = [h for h in para_etapa(etapa) if h["nodos"]]
    if not hs:
        return ""
    rotas = [h for h in hs if _aqui_vive() and "mac" in h["nodos"] and falta(h)]
    t = ("ARSENAL AUDIOVISUAL 1205 instalado en MetaGenesis (úsalo cuando sirva al propósito de la pieza; nada entra en las "
         "carpetas sin verificación del director; respeta licencias): ")
    cola = " NO disponibles ahora: %s." % ", ".join(h["nombre"] for h in rotas) if rotas else ""
    partes, fuera = [], []
    for h in [h for h in hs if h not in rotas]:
        como = h["como"].split(";")[0]
        como = como if len(como) <= 110 else como[:110].rsplit(" ", 1)[0] + "…"
        parte = "%s [%s%s] (%s)" % (h["nombre"], "/".join(h["nodos"]), " · " + h["aviso"] if h.get("aviso") else "", como)
        # 180: sitio para nombrar las que queden fuera
        if len(t) + len("; ".join(partes + [parte])) + len(cola) + 180 <= limite:
            partes.append(parte)
        else:
            fuera.append(h["nombre"])
    return (t + "; ".join(partes) + "." + (" También: %s." % ", ".join(fuera) if fuera else "") + cola)[:limite]


def estado():
    return {h["id"]: {"instalado": bool(h["ruta"]) and os.path.exists(h["ruta"]), "falta": falta(h) if h["nodos"] else [],
                      "nodos": h["nodos"], "licencia": h["licencia"]}
            for h in ARSENAL}


def main(argv):
    if "--estado" in argv:
        print(json.dumps(estado(), ensure_ascii=False, indent=1))
    elif "--etapa" in argv:
        print(texto_para_etapa(argv[argv.index("--etapa") + 1], 4000))
    else:
        print(json.dumps(ARSENAL, ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
