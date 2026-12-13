# Tanda 1213 · los repos de la colección «programación» de Instagram en toda MetaGenesis y StarSeed OS

Contrato de la Ola LIB1213. Léelo antes de tocar cualquier ficha, instalación o cableado de esta tanda.
Datos: `config/repos-libreria-1213.json`. Fecha: 13-12-2026 (dirección, a petición de Maggasukha).

## 1. Qué pidió Maggasukha (12-12, noche)

Instalar los repos de su colección «programación» de Instagram (445 únicos en 318 posts) en todos los IDE de
desarrollo y producción vinculados a cada canal de MetaGenesis, en toda MetaGenesis y en StarSeed OS donde
corresponda; cada uno en la Librería, autoactualizable y preinstalado cuando sea compatible con cada neurona y nodo;
en todas las áreas y sistemas (Astraura, la Protomolécula, los centros de creación de cada tipo de archivo o carpeta)
para ampliar lo más posible las capacidades nativas; y que cada agente, bot, director, canal y medio use el que mejor
le corresponda. Además: que las síntesis, que ya leen sus posts de Instagram y su actividad, busquen ahí referencias y
repos o herramientas nuevas para recomendar. Y que se compruebe que cada enlace de GitHub es el repo mencionado.

## 2. Verificación (hecha el 13-12 con la API autenticada de GitHub, cero créditos de IA)

- 443 entradas con dueño (2 duplicadas en la lista original). Existen 429; 23 estaban renombradas (GitHub redirige):
  la ficha usa siempre el nombre **canónico** (p. ej. `All-Hands-AI/OpenHands` → `OpenHands/OpenHands`,
  `ItzCrazyKns/Perplexica` → `ItzCrazyKns/Vane`, `fastrepl/hyprnote` → `fastrepl/anarlog`).
- 14 no existían con ese nombre. Encontrados por búsqueda y confirmados con `gh api` (6):
  `alexis3/antigravity-awesome-skills` → `sickn33/antigravity-awesome-skills`, `trith0803/code-review-graph` →
  `tirth8205/code-review-graph`, `OmniRoute/OmniRoute` → `cheaper-inference/OmniRoute`, `hrir88/mouzi` → `hsr88/mouzi`,
  `Jinketomy-Mashedlia/uPhone` → `Jinketomy-Masheldia/uPhone`, `LeonidShevchenko/earshot` → `Leonxlnx/earshot`.
  Sin repo fiable (en `sin_repo`, con su motivo): `deepseek-ai/DeepSeek-V4` (pesos en Hugging Face),
  `skill-ai/skill`, `cheahjs/free-llm-api-resources` (borrado), `renzoy/WacOS` (dos candidatos) y los 11 proyectos
  que el post no nombra.
- Mismo repo dos veces: `debpalash/OmniVoice-Studio` = `debpalash/VoiceStudio`, `lobehub/lobe-chat` =
  `lobehub/lobehub`, `calcom/cal.com` = `calcom/cal.diy`. 46 ya estaban en la Librería: siguen con su ficha.
- Herramientas del director: `~/.starseed/dir1212/repos/{verificar_repos.py,generar_tanda.py}` (Mac). SIN1213 las
  convierte en un módulo con pruebas para las tandas siguientes.

## 3. Lo que NO entra, y por qué (regla dura de la tanda)

- **Excluidos (24)**, en `excluidas`: malware o intrusión (RAT y botnets de Android, postexplotación, inhibidor de
  2,4 GHz, phishing, red team autónomo), quitar las salvaguardas de los modelos, eludir límites o pruebas de cuentas de
  terceros (choca con la economía de créditos honesta de MetaGenesis) y piratería o elusión de pago. **No se instalan,
  no se clonan y no se cablean a ningún agente, bot ni director.** Tampoco «Free LLM API Keys» (sin repo).
- **Revisar (14)**, en `revisar`: seguridad e ingeniería inversa de doble uso (hashcat, wifit3, maigret, mitmproxy,
  ghidra, ida-pro-mcp, nuclei, wireshark, trufflehog, ASC, Stryker, RuView, rea, gpu-unlock). Ninguna se cablea sola:
  decide Maggasukha dónde y para qué. `Kritt-ai/open-kritt` y `ruvnet/RuView` ya estaban en la Librería: igual.

## 4. Cómo entra en la Librería (354 fichas nuevas)

- Mismo contrato que las tandas 1025–1205: instalar en la Librería **solo registra la ficha y el enlace**; nada se
  descarga ni se ejecuta en la neurona del usuario. Autoactualización por `canal: "commits"` contra GitHub
  (`/api/library/actualizaciones`).
- `preinstalar: "siempre"` solo para lo ligero y con licencia libre: skills de agentes y catálogos de referencia (63).
  El resto `manual` hasta que el enjambre anote requisitos por neurona (§5).
- 75 fichas sin licencia declarada o con licencia propia: ficha sí; uso en producción solo tras leer la licencia.
- **El JSON pesa ~500 KB: prohibido importarlo de forma estática desde `packages.ts` ni desde nada que cuelgue del
  layout raíz** (metagenesis.md, «Publicar»): se carga perezoso (import dinámico) en la Librería y estático solo en
  rutas de servidor. Los ids de la siembra van en un módulo aparte, pequeño.

## 5. Instalación real, por medio (nunca lo pesado en la Mac de 8 GB)

| Medio | Qué recibe |
|---|---|
| **Maggabox** (almacén, 324 GB libres) | Copia canónica superficial de las 354 en `~/StarSeed-almacen/arsenal/repos-1213/<owner>__<repo>` (`clonar_maggabox.sh`, registro `_clonado.jsonl`); se pone al día con la misma orden. Servicios autoalojados que se pidan (n8n, Open WebUI, Perplexica/Vane, paperless…), bajo pedido. |
| **IDE de cada canal** (Claude Code, Antigravity/agy, Codex, Hermes, opencode) | Las **skills** (repos con `SKILL.md`) enlazadas en `~/.claude/skills`, `~/.agents/skills`, `~/.codex/skills`, `~/.hermes/skills`, como el arsenal 1205. Los **MCP**, por rol y no todos en todos: cada MCP cuesta contexto en cada turno (lección GitNexus). |
| **Astraura** | Motores y modelos locales (llama.cpp, whisper.cpp, faster-whisper, TTS pequeños, needle…) con requisitos por neurona (RAM, VRAM, arquitectura) según `src/lib/recursos-ia/compatibilidad.ts`; lo grande va a la Maggabox, al A1 o a Colab. |
| **Protomolécula y centros de creación** | Herramientas audiovisuales, 3D, voz, imagen, vídeo, documentos y CAD en el catálogo `proto-*` y en el estudio audiovisual, por paso de producción (00–09) y por tipo de archivo. |
| **Enjambre y directores** | Agentes, orquestadores, memoria y contexto de código como referencia y herramienta, con las mismas puertas de siempre. |
| **Librería / fuentes** | Listas *awesome*, cursos y libros como catálogos consultables (`starseed-fuentes`). |

## 6. Las síntesis buscan repos nuevos en Instagram (SIN1213)

Las síntesis ya leen la actividad de Instagram (`actividad_instagram.py`, exportación oficial y Drive). Desde esta tanda,
cada pasada busca en esos guardados (sobre todo la colección «programación») menciones de repos, programas y
herramientas; verifica cada uno en GitHub, aplica las exclusiones del §3 y lo ya presente en la Librería, y lo deja en el
**libro de recomendaciones** (`libro_recomendaciones.py`) como `propuesta` con su enlace y el post de origen. Nada se
instala solo desde una recomendación: entra por una tanda como esta.

## 7. Tareas (cola `cola-direccion-lib1213.json`)

LIB1213A módulo perezoso de la tanda · LIB1213B la Librería y las actualizaciones la muestran · LIB1213C siembra de las
63 «siempre» · LIB1213D skills en los IDE · LIB1213E MCP por rol · LIB1213F requisitos por neurona y catálogo de la
Protomolécula · SIN1213 las síntesis proponen repos desde Instagram. Cada una ≤ 3 archivos y ≤ 120 líneas por archivo.
