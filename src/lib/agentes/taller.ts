// ══════════════════════════════════════════════════════════════
// Taller del agente — catálogo unificado de recursos (2026-09-09)
// ──────────────────────────────────────────────────────────────
// Alex pidió «una ventana de habilidades, conexiones, MCP, prompts, plugins y
// memorias para los agentes, agregando los que ya tenemos y los de StarSeed OS
// de la librería y de Astraura». Esto es la capa de datos: reúne en UNA lista
// lo que ya existe de verdad en el repositorio, sin inventar catálogos nuevos.
//
// Módulo PURO: sin `node:*`, sin Supabase, sin red. Lo importan componentes de
// cliente, así que arrastrar aquí un módulo de servidor rompería el build de
// producción (lección del 2026-09-08 con `node:crypto`).
// ══════════════════════════════════════════════════════════════

import { PLAN_ESTADO, carpetaDeEstado, elegirBackend, lineaDiario, type FormaTrabajo } from "@/lib/agentes/ordenador-agente";

export type TipoRecurso =
  | "habilidad" | "conexion" | "mcp" | "prompt" | "plugin" | "herramienta" | "memoria";

export type OrigenRecurso = "os" | "biblioteca" | "astraura" | "enjambre";

/** Dónde vive el recurso: el navegador y los MCP locales son de la Mac. */
export type MaquinaRecurso = "mac" | "nube" | "cualquiera";

export interface RecursoAgente {
  id: string;
  tipo: TipoRecurso;
  origen: OrigenRecurso;
  nombre: string;
  descripcion: string;
  etiquetas: string[];
  /** Nombres de variables de entorno o condiciones. NUNCA valores de claves. */
  requiere: string[];
  maquina?: MaquinaRecurso;
  ruta?: string;
  docs?: string;
  /** Regla de privacidad del recurso, escrita para que el agente la lea antes
      de usarlo. Sin declararla, el Taller no promete nada sobre dónde corre. */
  privacidad?: string;
}

export interface ComprobacionRecurso {
  /** Operación inocua que permite observar si el recurso responde ahora. */
  accion: string;
  /** Evidencia mínima que convierte la comprobación en positiva. */
  disponibleSi: string;
}

/** Contrato más estricto para una vía de navegador del Taller. */
export interface RecursoNavegador extends RecursoAgente {
  capacidades: string[];
  limites: string[];
  comprobacion: ComprobacionRecurso;
}

/* ── Navegador: verificado en vivo el 2026-09-08 ────────────────────────────
   En el Chrome de la Mac, con la sesión de fundacionstarseed@gmail.com, están
   instaladas las extensiones de Claude y de ChatGPT. `list_connected_browsers`
   devolvió 1 navegador y `Control_Chrome.list_tabs` respondió con las pestañas.
   El navegador es una capacidad de la MAC: los agentes del enjambre que corren
   en el contenedor de la nube NO llegan a ese Chrome.                        */
export const RECURSOS_NAVEGADOR: RecursoNavegador[] = [
  {
    id: "os:claude-en-chrome", tipo: "herramienta", origen: "os", maquina: "mac",
    nombre: "Claude en Chrome",
    descripcion: "Extensión de Claude en el Chrome de la fundación; solo está viva cuando la extensión expone una conexión comprobada.",
    etiquetas: ["navegador", "web", "pestañas", "formularios", "captura"],
    requiere: ["CLAUDE_EN_CHROME_CONECTADO"],
    capacidades: ["Navegar y leer páginas", "Capturar la vista", "Rellenar formularios"],
    limites: ["Solo funciona en la Mac con la extensión conectada", "No introduce contraseñas ni datos de pago", "No publica, envía ni acepta términos sin autorización explícita"],
    comprobacion: {
      accion: "Consultar los navegadores conectados con list_connected_browsers.",
      disponibleSi: "La respuesta incluye un Chrome conectado mediante la extensión de Claude.",
    },
    docs: "https://claude.com/chrome",
  },
  {
    id: "os:control-chrome", tipo: "mcp", origen: "os", maquina: "mac",
    nombre: "Control Chrome (MCP local)",
    descripcion: "Servidor MCP local para conducir el Chrome de la Mac; estar instalado no significa que esté conectado en este turno.",
    etiquetas: ["navegador", "mcp", "pestañas", "javascript"],
    requiere: ["CONTROL_CHROME_CONECTADO"],
    capacidades: ["Abrir URL", "Listar y cambiar pestañas", "Leer contenido", "Ejecutar JavaScript en una pestaña"],
    limites: ["Solo lo alcanzan agentes que corren en la Mac", "Depende de que Chrome y el MCP local respondan", "No convierte una sesión abierta en permiso para acciones externas"],
    comprobacion: {
      accion: "Invocar Control_Chrome.list_tabs sin modificar ninguna pestaña.",
      disponibleSi: "La llamada responde correctamente con la lista de pestañas, aunque esté vacía.",
    },
  },
  {
    id: "astraura:browser-tool", tipo: "herramienta", origen: "astraura", maquina: "cualquiera",
    nombre: "Navegador autónomo 1.58",
    descripcion: "browser_tool del backend Astraura 1.58, accesible por el proxy del OS cuando el backend y la herramienta responden.",
    etiquetas: ["navegador", "autónomo", "astraura", "sin-api", "paneles", "documentación"],
    requiere: ["ASTRAURA_158_BROWSER_TOOL_SANO"],
    capacidades: ["Buscar en la web", "Navegar a una URL", "Ejecutar acciones admitidas", "Indexar contenido en memoria"],
    limites: ["No hereda las sesiones del Chrome de la Mac", "Solo ejecuta las acciones que admita el backend desplegado", "Un backend accesible no prueba por sí solo que browser_tool esté sano"],
    comprobacion: {
      accion: "Ejecutar una búsqueda inocua mediante /api/ai/astraura-158/api/browser/search.",
      disponibleSi: "El proxy y browser_tool responden con éxito; no basta con tener ASTRAURA_158_URL configurada.",
    },
    ruta: "backend/app/tools/browser_tool.py",
  },
  // 2027-01-02 · blood-browser (MIT), aprobado por Maggasukha. Va el último: es
  // el respaldo de las vías que ya funcionan. El OS no lo descarga ni lo
  // arranca; se conecta por su servidor MCP en el aparato donde esté instalado.
  {
    id: "os:blood-browser", tipo: "mcp", origen: "os", maquina: "cualquiera",
    nombre: "blood-browser (navegador ligero sin Chromium)",
    descripcion: "Abre páginas sin ventana, ejecuta su JavaScript y las devuelve en HTML o Markdown, como captura o como documento. Ocupa unos 26 MB y no se descarga hasta que decides instalarlo. Funciona en Mac con Apple Silicon, Windows, Linux y servidores; en un teléfono o una Raspberry Pi 4 se usa desde otro aparato o servidor propio de tu red. Si no tienes ninguno, pega el texto de la página en el chat.",
    etiquetas: ["navegador", "web", "markdown", "captura", "mcp", "sin chromium"],
    requiere: ["BLOOD_BROWSER_MCP_CONECTADO"],
    capacidades: ["Leer páginas que necesitan JavaScript", "Pasar una página a Markdown", "Extraer enlaces y datos con selectores CSS", "Capturar la página o guardarla como PDF", "Automatizar clics y escritura"],
    limites: ["No usa Chromium: una página compleja puede verse distinta", "Windows y Linux x64 necesitan AVX2; Linux Arm64, instrucciones dot-product; Linux, glibc 2.28 o posterior", "No hereda las sesiones del Chrome de la Mac", "Estar en la Biblioteca no significa que esté instalado ni conectado"],
    comprobacion: {
      accion: "Pedir al servidor MCP de blood-browser su lista de herramientas (tools/list), sin abrir ninguna página.",
      disponibleSi: "El servidor responde con al menos una herramienta; no basta con tener la ficha en la Biblioteca.",
    },
    privacidad: "La página se abre desde el aparato o servidor donde corre blood-browser. Para lo privado, usa solo un aparato de tu cuenta, nunca un servidor ajeno.",
    docs: "https://github.com/context-dot-dev/blood-browser",
  },
];

/** Obscura (Apache-2.0): navegador headless en Rust que se conecta por su propio
    servidor MCP. Va aparte de las tres vías de arriba porque no viene puesto:
    solo cuenta cuando alguien lo ha arrancado y ha contestado. */
export const RECURSO_OBSCURA: RecursoNavegador = {
  id: "os:obscura", tipo: "mcp", origen: "os", maquina: "cualquiera",
  nombre: "Obscura (navegador ligero)",
  descripcion: "Navegador sin ventana que ejecuta el JavaScript de la página y la devuelve en Markdown, sin Chromium. Se conecta con «obscura mcp» o, para Puppeteer y Playwright, con «obscura serve». Ocupa unos 70 MB de descarga y 160 MB en disco.",
  etiquetas: ["navegador", "mcp", "web", "javascript", "markdown", "captura"],
  requiere: ["OBSCURA_MCP_CONECTADO"],
  capacidades: ["Abrir una URL y leerla en Markdown", "Pulsar y rellenar elementos", "Capturar la vista y exportar PDF"],
  limites: ["Mac, Windows y Linux; un teléfono usa el de otro aparato", "No hereda las sesiones de ningún navegador", "No abre direcciones de la red privada salvo que se le permita al arrancar", "WebGL y parte del CSS pueden verse distinto que en Chromium"],
  comprobacion: {
    accion: "Enviar tools/list al servidor MCP de Obscura sin abrir ninguna página.",
    disponibleSi: "La respuesta incluye browser_navigate y browser_markdown.",
  },
  privacidad: "Las páginas se abren desde el aparato donde corre Obscura, sin pasar por un servicio ajeno. Fuera de ese aparato el servidor exige una clave.",
  ruta: "src/ai/astraura/web-access.ts",
  docs: "https://github.com/h4ckf0r0day/obscura",
};

/** Herramientas reales del backend 1.58 (viven en el repo `astraura`). */
export const RECURSOS_ASTRAURA: RecursoAgente[] = [
  { id: "astraura:terminal", tipo: "herramienta", origen: "astraura", nombre: "Terminal 1.58",
    descripcion: "Ejecuta órdenes en la neurona con permisos y registro.", etiquetas: ["terminal", "shell", "sistema"],
    requiere: [], ruta: "backend/app/tools/terminal_tool.py" },
  { id: "astraura:explorador", tipo: "herramienta", origen: "astraura", nombre: "Explorador del dispositivo",
    descripcion: "Recorre y describe el sistema de archivos de la neurona.", etiquetas: ["archivos", "explorador", "sistema"],
    requiere: [], ruta: "backend/app/tools/system_explorer.py" },
  { id: "astraura:sentidos", tipo: "herramienta", origen: "astraura", nombre: "Sentidos del sistema",
    descripcion: "Sensorium: CPU, memoria, batería, red y clima de la neurona.", etiquetas: ["sensores", "telemetría", "sensorium"],
    requiere: [], ruta: "backend/app/tools/system_senses.py" },
  { id: "astraura:crawl", tipo: "herramienta", origen: "astraura", nombre: "Rastreo web",
    descripcion: "Descarga y limpia páginas para alimentar memorias y publicaciones.", etiquetas: ["web", "crawl", "investigación"],
    requiere: [], ruta: "backend/app/tools/web_crawl_tool.py" },
  { id: "astraura:almacenamiento", tipo: "herramienta", origen: "astraura", nombre: "Adaptadores de almacenamiento",
    descripcion: "Enrutamiento de medios y archivos entre neurona, Drive y la nube.", etiquetas: ["almacenamiento", "drive", "medios"],
    requiere: [], ruta: "backend/app/tools/storage_adapters.py" },
  { id: "astraura:biblioteca", tipo: "habilidad", origen: "astraura", nombre: "Biblioteca StarSeed",
    descripcion: "Habilidad de acceso a la Biblioteca del OS desde el backend 1.58.", etiquetas: ["biblioteca", "conocimiento"],
    requiere: [], ruta: "backend/app/skills/starseed_library.py" },
  { id: "astraura:cerebros", tipo: "memoria", origen: "astraura", nombre: "Cerebros y memorias 1.58",
    descripcion: "Memorias multidimensionales por personalidad: recuerdos, corpus de aprendizaje y adaptadores LoRA.", etiquetas: ["memoria", "cerebro", "aprendizaje", "lora"],
    requiere: [], ruta: "backend/app/memory" },
];

/* ── Descubrimiento progresivo del servidor MCP de Genesis (2026-10-31) ─────
   AGT1025C: el módulo ya existe (`descubrimiento-progresivo.ts`); aquí se
   declara para que el Taller lo enseñe como recurso real. Con `?modo=progresivo`
   el servidor ofrece tres metaherramientas en vez de todas y descubre el resto
   por palabras clave según el contexto del modelo. Sin pedirlo, nada cambia. */
export const RECURSOS_MCP: RecursoAgente[] = [
  {
    id: "os:genesis-mcp-progresivo", tipo: "mcp", origen: "os", maquina: "cualquiera",
    nombre: "Descubrimiento progresivo de herramientas MCP",
    descripcion: "El servidor MCP de Genesis, con `?modo=progresivo`, enseña tres metaherramientas en vez de todas y descubre las demás por palabras clave según el contexto del modelo, para no gastar la ventana de un modelo pequeño.",
    etiquetas: ["mcp", "herramientas", "descubrimiento", "contexto", "modelo pequeño"],
    requiere: [],
    ruta: "src/lib/genesis/mcp/descubrimiento-progresivo.ts",
    docs: "architecture/repos-libreria-1025.md",
  },
];

/* ── ArtCraft: tres MCP del OS por la pasarela, con directorio de trabajo ──
   El agente no recibe rutas absolutas ni red: pide por `/api/artcraft/<app>` y
   la pasarela resuelve nombres dentro de su directorio de trabajo. `requiere`
   lleva SOLO nombres de condiciones, nunca valores de claves (contrato §4.1). */
export const RECURSOS_ARTCRAFT: RecursoAgente[] = [
  {
    id: "os:artcraft-figcraft", tipo: "mcp", origen: "os", maquina: "cualquiera",
    nombre: "FigCraft por la pasarela ArtCraft",
    descripcion: "Diseño de interfaces y widgets por la pasarela ArtCraft, con directorio de trabajo y sin red.",
    etiquetas: ["diseño", "interfaz", "widgets"],
    requiere: ["NEURONA_CON_PASARELA_ARTCRAFT"],
    ruta: "/api/artcraft/figcraft",
    docs: "architecture/artcraft-y-rare.md",
  },
  {
    id: "os:artcraft-gridcraft", tipo: "mcp", origen: "os", maquina: "cualquiera",
    nombre: "GridCraft por la pasarela ArtCraft",
    descripcion: "Hojas de cálculo y tablas por la pasarela ArtCraft, con directorio de trabajo y sin red.",
    etiquetas: ["hoja de cálculo", "datos", "tabla"],
    requiere: ["NEURONA_CON_PASARELA_ARTCRAFT"],
    ruta: "/api/artcraft/gridcraft",
    docs: "architecture/artcraft-y-rare.md",
  },
  {
    id: "os:artcraft-deckcraft", tipo: "mcp", origen: "os", maquina: "cualquiera",
    nombre: "DeckCraft por la pasarela ArtCraft",
    descripcion: "Presentaciones y exportación a pptx o pdf por la pasarela ArtCraft, con directorio de trabajo y sin red.",
    etiquetas: ["presentación", "diapositivas", "pptx", "pdf"],
    requiere: ["NEURONA_CON_PASARELA_ARTCRAFT"],
    ruta: "/api/artcraft/deckcraft",
    docs: "architecture/artcraft-y-rare.md",
  },
];

/** Memorias del OS que un agente puede leer y escribir. */
export const RECURSOS_MEMORIA: RecursoAgente[] = [
  { id: "os:memory-root", tipo: "memoria", origen: "os", nombre: "Memory root de StarSeed",
    descripcion: "La memoria viva portátil: soul, ego, skills, style, memory, dream, accounts, tasks y logs, con espejo en Google Drive.",
    etiquetas: ["memoria", "raíz", "portátil", "drive"], requiere: [], ruta: "starseed_memory_root/" },
  { id: "os:memorias-profundas", tipo: "memoria", origen: "os", nombre: "Memoria profunda del proyecto",
    descripcion: "Principios, arquitectura, glosario, roadmap y bitácora de estado; mandan sobre el criterio del agente.",
    etiquetas: ["memoria", "principios", "arquitectura"], requiere: [], ruta: "memory/" },
  { id: "os:exocortex", tipo: "memoria", origen: "os", nombre: "Exocórtex y bóvedas",
    descripcion: "Memorias y bóvedas del usuario, con permisos por ámbito y vínculos externos.",
    etiquetas: ["memoria", "bóveda", "privacidad"], requiere: [], ruta: "src/components/exocortex" },
  { id: "os:cuadernos", tipo: "memoria", origen: "os", nombre: "Cuadernos de NotebookLM",
    descripcion: "Los tres cuadernos fundamentales del proyecto y los artefactos de su Studio (audio, diapositivas, vídeo, mapa mental, informes, fichas, cuestionarios, infografías).",
    etiquetas: ["memoria", "notebooklm", "fundamentos", "audiovisual"], requiere: [], maquina: "mac",
    docs: "https://notebook.google.com/" },
];

/* 2026-09-08 · Ola 297 · NV1: las reglas se declaran ANTES de `PROMPTS_BASE`
   porque el prompt de navegación las reutiliza; al revés habría zona muerta
   (TDZ) al evaluar el módulo. */
/** Reglas que acompañan a cualquier recurso de navegación. */
export const REGLAS_NAVEGADOR: string[] = [
  "Nunca introducir contraseñas ni datos de pago.",
  "Nunca aceptar términos, publicar, enviar formularios ni comprar sin la palabra explícita de Alex.",
  "En los avisos de cookies, siempre la opción más restrictiva.",
  "Jamás sacar claves ni tokens de la máquina dentro de un contexto de navegación.",
];

/** Plantillas de prompt útiles de verdad para un agente de StarSeed. */
export const PROMPTS_BASE: RecursoAgente[] = [
  { id: "prompt:investigar", tipo: "prompt", origen: "os", nombre: "Investigar y citar fuentes",
    descripcion: "Busca, contrasta al menos dos fuentes y cita cada afirmación con su enlace; di lo que NO se pudo verificar.",
    etiquetas: ["investigación", "fuentes", "rigor"], requiere: [] },
  { id: "prompt:canal", tipo: "prompt", origen: "os", nombre: "Redactar para un canal",
    descripcion: "Escribe con la voz de la personalidad del canal, con su cadencia y su formato, y deja el borrador para visto bueno: nunca publiques solo.",
    etiquetas: ["canales", "contenido", "voz"], requiere: [] },
  { id: "prompt:revisar", tipo: "prompt", origen: "os", nombre: "Revisar código con radio de impacto",
    descripcion: "Revisa el diff citando archivo y línea, di qué flujos toca según el grafo del código y separa lo bloqueante de lo opinable.",
    etiquetas: ["código", "revisión", "impacto"], requiere: [] },
  { id: "prompt:memoria", tipo: "prompt", origen: "os", nombre: "Resumir una memoria de cerebro",
    descripcion: "Condensa una memoria conservando nombres, fechas y decisiones; nunca inventes lo que no está.",
    etiquetas: ["memoria", "resumen"], requiere: [] },
  { id: "prompt:ola", tipo: "prompt", origen: "os", nombre: "Planificar una ola",
    descripcion: "Parte el trabajo en tareas de ≤3 archivos con enunciado medido, archivos, dependencias y tests de funciones puras.",
    etiquetas: ["olas", "planificación", "enjambre"], requiere: [] },
  // 2026-09-08 · Ola 297 · NV1: quien conduce un navegador actúa en nombre de la
  // fundación con sus sesiones ya iniciadas; las cuatro reglas viajan con el
  // prompt para que ningún agente tenga que acordarse de ellas.
  { id: "prompt:navegador", tipo: "prompt", origen: "os", nombre: "Conducir un navegador con cuidado",
    descripcion: REGLAS_NAVEGADOR.join(" "),
    etiquetas: ["navegador", "seguridad", "reglas", "consentimiento"], requiere: [] },
];

/* 2026-10-20 · Ola 1020U · TRD1020F: las dos herramientas que pide
   `architecture/repos-libreria-1020d.md` §4. El motor por capas ya existe
   (`src/lib/traduccion/motor.ts`) y el cliente de Stirling-PDF también
   (`src/lib/integrations/clients/stirling-pdf.ts`); aquí solo se declaran para
   que cualquier agente las vea, con su privacidad ANTES de usarlas. No se
   inventa un cliente nuevo ni se promete una operación que la instancia no tenga. */
export const RECURSOS_TRADUCCION_PDF: RecursoAgente[] = [
  {
    id: "os:traducir", tipo: "herramienta", origen: "os", maquina: "cualquiera",
    nombre: "Traducir",
    descripcion: "Traduce textos con el motor por capas: el traductor del navegador (sin red), LibreTranslate de la neurona, de la malla o del cerebro y Astraura solo para lo que Argos no cubre. Cada traducción dice qué motor la hizo y la marca no se traduce.",
    etiquetas: ["traduccion", "idiomas", "libretranslate", "astraura", "privacidad"],
    requiere: [],
    privacidad: "Lo privado (mensajes, documentos y memorias personales) solo se traduce en el aparato, en neuronas de la misma cuenta o en servidores del cerebro; nunca en un servidor ajeno ni en la instancia pública de pago. En modo privado el motor descarta la malla y los alcances públicos.",
    ruta: "src/lib/traduccion/motor.ts",
  },
  {
    id: "astraura:editar-pdf", tipo: "herramienta", origen: "astraura", maquina: "cualquiera",
    nombre: "Editar PDF",
    descripcion: "Edita PDF con el cliente de Stirling-PDF del OS (fusionar, imagen, texto, rotar, dividir, quitar y reordenar páginas, comprimir, OCR y marca de agua) y ofrece solo las operaciones que la instancia colocada por la bolsa tenga de verdad, leídas de su descripción de API.",
    etiquetas: ["pdf", "stirling-pdf", "edicion", "archivos", "privacidad"],
    requiere: [],
    privacidad: "Un PDF privado solo va a una instancia de Stirling-PDF del aparato, de la cuenta o del cerebro; nunca a un servidor ajeno. El resultado se guarda como versión nueva, nunca encima del original.",
    ruta: "src/lib/integrations/clients/stirling-pdf.ts",
  },
];

/* ── Ordenador del agente: carpeta de estado, diario y backend ─────────────
   El patrón vive en `ordenador-agente.ts`; aquí se declara para que el Taller
   enseñe la carpeta real, el formato del diario y qué backend pide cada forma
   de trabajo. No se promete ninguna ejecución que el OS no tenga ya. */
const FORMAS_ORDENADOR: { forma: FormaTrabajo; etiqueta: string }[] = [
  { forma: "archivos-y-datos", etiqueta: "archivos y datos" },
  { forma: "codigo-js", etiqueta: "código JavaScript" },
  { forma: "linux-completo", etiqueta: "Linux completo" },
];

/** Una línea de ejemplo, serializada por la misma función que usa el almacén. */
const EJEMPLO_DIARIO = lineaDiario({ t: 0, op: "listar", ruta: PLAN_ESTADO.memoria });
const CARPETA_ESTADO_EJEMPLO = carpetaDeEstado("aurora", "personal");

/** Backend que pide cada forma cuando el ámbito permite pago y ya tiene cuenta. */
function backendPorForma(): string {
  return FORMAS_ORDENADOR.map(({ forma, etiqueta }) => {
    const { backend } = elegirBackend(forma, { privado: false, permitePago: true, cuentaCloudflare: true });
    return `${etiqueta}: ${backend ?? "neurona"}`;
  }).join("; ");
}

export const RECURSOS_ORDENADOR: RecursoAgente[] = [
  {
    id: "os:ordenador-agente", tipo: "herramienta", origen: "os", maquina: "cualquiera",
    nombre: "Carpeta de estado y ordenador del agente",
    descripcion: `Cada agente vive en una carpeta por ámbito (${CARPETA_ESTADO_EJEMPLO}${PLAN_ESTADO.memoria}), con notas en ${PLAN_ESTADO.notas}, resultados en ${PLAN_ESTADO.resultados} y un diario append-only en ${PLAN_ESTADO.diario}; una línea del diario es ${EJEMPLO_DIARIO}. Backend por forma del trabajo: ${backendPorForma()}.`,
    etiquetas: ["ordenador", "estado", "diario", "memoria", "backend", "cloudflare", "linux"],
    requiere: [], ruta: "src/lib/agentes/ordenador-agente.ts", docs: "architecture/repos-libreria-1025.md",
    privacidad: `La red de todo backend es «${PLAN_ESTADO.red}»: lo privado se queda en la neurona y el ordenador de fuera solo se usa si el ámbito permite pago y la persona ya tiene su cuenta.`,
  },
];

<<<<<<< HEAD
/* ── Escritura: la habilidad vive en el chat de Astraura; aquí se declara para
   que cualquier agente la encuentre con su regla de privacidad a la vista. ── */
export const RECURSOS_ESCRITURA: RecursoAgente[] = [
  {
    id: "os:humanizar-texto", tipo: "habilidad", origen: "os", maquina: "cualquiera",
    nombre: "Humanizar texto",
    descripcion: "Reescribe un borrador para quitarle el tono de IA, imita el estilo de una muestra o solo señala los patrones sin reescribir. Conserva código, enlaces, citas y cifras, y no añade hechos: conviene comprobar los datos antes de publicar.",
    etiquetas: ["escritura", "redacción", "estilo", "humanizar", "borrador"],
    requiere: [],
    privacidad: "El texto va a la misma fuente de inteligencia que usa el chat. Si es privado, elige una fuente local o de otra neurona tuya antes de pegarlo.",
    ruta: "src/lib/astraura/chat-herramientas.ts",
    docs: "https://github.com/blader/humanizer",
  },
];

/* ── Revisión de código con Open Code Review (Apache-2.0) ──────────────────
   Se conecta por su programa `ocr`, sin copiar código suyo. Va en modo
   delegado: `ocr` elige los archivos y las reglas, y la revisión la escribe el
   modelo que ya usa el agente, así que no pide clave ni modelo aparte. Nada se
   instala ni se ejecuta desde aquí: son las órdenes para cuando se use. */
export type SistemaRevision = "macos" | "windows" | "linux" | "android" | "ios" | "otro";

export interface PlanRevisionCodigo {
  /** `aqui`: cabe en este aparato · `otro-aparato`: no cabe · `comprobar`: no se sabe qué aparato es. */
  modo: "aqui" | "otro-aparato" | "comprobar";
  texto: string;
}

/** Ficha de la Biblioteca que enciende la función (la crea la aprobación del repositorio). */
export const PAQUETE_REVISION_CODIGO = "lib-alibaba-open-code-review";

/** Órdenes exactas de `ocr`; `instalar` solo si falta el programa y la persona acepta. */
export const ORDENES_REVISION_CODIGO = {
  comprobar: "ocr --version",
  instalar: "npm install -g @alibaba-group/open-code-review",
  archivos: "ocr delegate preview --from main --format json",
  reglas: "ocr delegate rule --from main <archivos>",
  cambios: "git diff main...HEAD -- <archivos>",
  /** Sin `--from`, `ocr` mira lo que aún no tiene commit, también los archivos nuevos. */
  archivosSinCommit: "ocr delegate preview --format json",
  reglasSinCommit: "ocr delegate rule <archivos>",
  cambiosSinCommit: "git diff HEAD -- <archivos>",
  conModeloPropio: "ocr review --from main --format json",
  sinCambios: "ocr scan --path <carpeta>",
} as const;

const REQUISITOS_REVISION = "Git 2.41 o superior y Node con npm; la instalación ocupa unos 65 MB";

/** Cómo revisar código en este aparato. Donde no cabe `ocr`, lo dice y manda a otro aparato propio. */
export function planRevisionCodigo(sistema: SistemaRevision): PlanRevisionCodigo {
  if (sistema === "android" || sistema === "ios") {
    return {
      modo: "otro-aparato",
      texto: "Este teléfono o tableta no puede ejecutar `ocr`. Se usa en un ordenador o servidor propio de la red (macOS, Windows o Linux). Si no hay ninguno, la revisión completa no se puede hacer: solo se puede comentar el código que se pegue en el chat.",
    };
  }
  if (sistema === "otro") {
    return {
      modo: "comprobar",
      texto: `No se sabe qué aparato es este. \`ocr\` funciona en un ordenador o servidor con macOS, Windows o Linux, con ${REQUISITOS_REVISION}.`,
    };
  }
  return { modo: "aqui", texto: `Este ordenador puede ejecutar \`ocr\`. Necesita ${REQUISITOS_REVISION}.` };
}

export const RECURSOS_REVISION_CODIGO: RecursoAgente[] = [
  {
    id: "os:open-code-review", tipo: "herramienta", origen: "os", maquina: "cualquiera",
    nombre: "Revisar código con Open Code Review",
    descripcion: `Revisa los cambios de un repositorio Git línea por línea. \`${ORDENES_REVISION_CODIGO.archivos}\` da los archivos, \`${ORDENES_REVISION_CODIGO.reglas}\` las reglas de cada uno (sin \`--from main\`, lo que aún no tiene commit), y la revisión la escribe el modelo del propio agente, sin otra clave. Con un modelo ya configurado en \`ocr\`, \`${ORDENES_REVISION_CODIGO.conModeloPropio}\` la hace entera; \`${ORDENES_REVISION_CODIGO.sinCambios}\` revisa una carpeta sin cambios previos. Necesita ${REQUISITOS_REVISION}. Si falta, se instala con permiso de la persona: \`${ORDENES_REVISION_CODIGO.instalar}\`.`,
    etiquetas: ["código", "revisión", "git", "diff", "calidad"],
    requiere: [],
    privacidad: "Elegir archivos y reglas ocurre en el propio aparato. El código revisado lo lee el modelo que escribe la revisión: si es privado, debe ser un modelo del aparato o de un servidor propio.",
    ruta: "src/lib/astraura/chat-herramientas.ts",
    docs: "https://github.com/alibaba/open-code-review",
  },
];

/* ── Localdive: manejar el ordenador hablando o escribiendo (Apache-2.0) ────
   Se usa como programa aparte, sin copiar código suyo, y completa el Control
   directo del OS. Nada se instala ni se ejecuta desde aquí. Un navegador no
   puede saber si está instalado: el plan dice si cabe, nunca que ya esté. */
type SistemaLocaldive = Extract<SistemaRevision, "macos" | "windows" | "linux">;

export interface PlanLocaldive {
  modo: PlanRevisionCodigo["modo"];
  texto: string;
  /** Órdenes de instalación que valen aquí, o las de los tres sistemas si se usará en otro aparato. */
  instalar: string[];
}

/** Ficha de la Biblioteca que enciende la función (la crea la aprobación del repositorio). */
export const PAQUETE_LOCALDIVE = "lib-eschatialabs-localdive";

/** Órdenes de `localdive`; las de instalar y preparar, solo si la persona acepta. */
export const ORDENES_LOCALDIVE = {
  pedir: "localdive do '<petición>'",
  soloGuiar: "localdive do '<petición>' --show",
  comprobar: "localdive setup",
  descargar: "localdive setup --yes",
  mcp: "localdive mcp",
  instalar: {
    macos: "brew install eschatialabs/tap/localdive",
    windows: "scoop bucket add eschatialabs https://github.com/EschatiaLabs/scoop-bucket; scoop install localdive",
    linux: "npm install -g localdive",
  } satisfies Record<SistemaLocaldive, string>,
} as const;

/** Peso de los modelos (cerebro y vista) y memoria que pide cada perfil, según su guía de modelos. */
const MODELOS_LOCALDIVE = { ramMinimaGb: 8, ligero: "3.4 GB (con 8 GB de memoria)", medio: "6.7 GB (con 16 GB o más)" } as const;

const REQUISITOS_LOCALDIVE = `Ollama 0.12.11 o posterior, permisos de pantalla y teclado (y de micrófono para hablarle) y modelos que ocupan unos ${MODELOS_LOCALDIVE.ligero} o ${MODELOS_LOCALDIVE.medio}`;
const REQUISITOS_LOCALDIVE_LINUX = "; en Linux, además, Node.js 18 o posterior, uv o pipx y una sesión X11 (con Wayland funciona a medias)";

/** Cómo usar localdive desde este aparato. Sin dato de memoria no se descarta el equipo. */
export function planLocaldive(sistema: SistemaRevision, ramGb?: number): PlanLocaldive {
  const todas = Object.entries(ORDENES_LOCALDIVE.instalar).map(([s, orden]) => `${s}: ${orden}`);
  const requisitos = `${REQUISITOS_LOCALDIVE}${REQUISITOS_LOCALDIVE_LINUX}`;
  if (sistema === "otro") {
    return {
      modo: "comprobar", instalar: todas,
      texto: `No se sabe qué aparato es este. Localdive solo funciona en un ordenador con macOS, Windows o Linux, no en teléfonos, tabletas ni Chromebooks. Necesita ${requisitos}.`,
    };
  }
  const movil = sistema === "android" || sistema === "ios";
  if (movil || (ramGb !== undefined && ramGb < MODELOS_LOCALDIVE.ramMinimaGb)) {
    const motivo = movil
      ? "Este teléfono o tableta no puede ejecutar localdive."
      : `Este ordenador tiene menos de ${MODELOS_LOCALDIVE.ramMinimaGb} GB de memoria y localdive no cabe.`;
    return {
      modo: "otro-aparato", instalar: todas,
      texto: `${motivo} Se usa en otro ordenador propio con macOS, Windows o Linux y al menos ${MODELOS_LOCALDIVE.ramMinimaGb} GB. Si no hay ninguno, no se puede usar. Ese ordenador necesita ${requisitos}.`,
    };
  }
  return {
    modo: "aqui", instalar: [ORDENES_LOCALDIVE.instalar[sistema]],
    texto: `En este ordenador se puede usar localdive. Necesita ${REQUISITOS_LOCALDIVE}${sistema === "linux" ? REQUISITOS_LOCALDIVE_LINUX : ""}.`,
  };
}

const RECURSOS_LOCALDIVE: RecursoAgente[] = [
  {
    id: "os:localdive", tipo: "mcp", origen: "os", maquina: "cualquiera",
    nombre: "Localdive (manejar el ordenador con la voz)",
    descripcion: `Escucha, lee la pantalla y maneja ratón y teclado con modelos locales de Ollama, en macOS, Windows y Linux. Un agente del mismo ordenador lo usa con «${ORDENES_LOCALDIVE.mcp}». Necesita ${REQUISITOS_LOCALDIVE}${REQUISITOS_LOCALDIVE_LINUX}. Los modelos se descargan solo cuando la persona lo prepara.`,
    etiquetas: ["ordenador", "pantalla", "ratón", "teclado", "voz", "mcp", "local"],
    requiere: ["LOCALDIVE_MCP_CONECTADO"],
    privacidad: "Con los modelos locales, pantalla y voz se quedan en el ordenador. Un agente conectado por MCP recibe las capturas y transcripciones: si ese agente vive en la nube, salen de él. Nunca se usa --yolo ni --allow-risky, que quitan la confirmación de las acciones delicadas.",
    ruta: "src/lib/astraura/chat-herramientas.ts",
    docs: "https://github.com/EschatiaLabs/localdive",
=======
/* ── llamafile: IA sin conexión en un solo archivo ─────────────────────────
   Los modelos, su tamaño y el modo de cada aparato viven en «Recursos de IA»
   (`catalogo.ts` y `compatibilidad.ts`); aquí se declara para que un agente sepa
   que puede pedirle texto o transcripción a uno que YA esté en marcha. */
export const RECURSOS_LLAMAFILE: RecursoAgente[] = [
  {
    id: "os:llamafile", tipo: "herramienta", origen: "os", maquina: "cualquiera",
    nombre: "llamafile: conversar sin conexión",
    descripcion: "Modelo de lenguaje en un solo archivo para Mac, Windows y Linux, sin instalar nada. En marcha responde con una API compatible con OpenAI en http://127.0.0.1:8796/v1. Qué archivo conviene a cada aparato y cuánto ocupa se ve en «Recursos de IA».",
    etiquetas: ["modelo", "local", "sin conexión", "texto", "llamafile", "privacidad"],
    requiere: ["LLAMAFILE_EN_MARCHA"],
    privacidad: "Lo que se le escribe no sale del equipo que lo ejecuta. El agente no lo descarga ni lo arranca por su cuenta: lo decide la persona, sabiendo cuánto ocupa.",
    ruta: "src/lib/recursos-ia/catalogo.ts",
    docs: "https://docs.mozilla.ai/llamafile",
  },
  {
    id: "os:whisperfile", tipo: "herramienta", origen: "os", maquina: "cualquiera",
    nombre: "whisperfile: audio a texto sin conexión",
    descripcion: "Transcribe grabaciones WAV, MP3, FLAC y Ogg en el propio equipo y traduce la voz solo al inglés. En marcha recibe el audio en POST http://127.0.0.1:8797/inference.",
    etiquetas: ["audio", "transcripción", "voz", "dictado", "sin conexión", "privacidad"],
    requiere: ["WHISPERFILE_EN_MARCHA"],
    privacidad: "El audio no sale del equipo que lo transcribe. El agente no lo descarga ni lo arranca por su cuenta: lo decide la persona, sabiendo cuánto ocupa.",
    ruta: "src/lib/recursos-ia/catalogo.ts",
    docs: "https://docs.mozilla.ai/llamafile/whisperfile",
>>>>>>> d19fdbafc4 (Ola 1022C · Carril de alta capacidad en la nube · REP-mozilla-ai-llamafile: Integrar mozilla-ai/llamafile en StarSeed OS)
  },
];

function sinTildes(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** ¿Este recurso existe en esa máquina? Sin `maquina` declarada, en las dos. */
export function disponibleEn(r: RecursoAgente, maquina: "mac" | "nube"): boolean {
  if (!r.maquina || r.maquina === "cualquiera") return true;
  return r.maquina === maquina;
}

export function filtrarRecursos(
  recursos: RecursoAgente[],
  f: { tipo?: TipoRecurso; origen?: OrigenRecurso; texto?: string },
): RecursoAgente[] {
  const t = f.texto ? sinTildes(f.texto) : "";
  return recursos.filter((r) => {
    if (f.tipo && r.tipo !== f.tipo) return false;
    if (f.origen && r.origen !== f.origen) return false;
    if (!t) return true;
    return sinTildes(`${r.nombre} ${r.descripcion} ${r.etiquetas.join(" ")}`).includes(t);
  });
}

export function agruparPorTipo(recursos: RecursoAgente[]): Record<string, RecursoAgente[]> {
  const out: Record<string, RecursoAgente[]> = {};
  for (const r of recursos) (out[r.tipo] ??= []).push(r);
  return out;
}

/** Puntúa por palabras de la tarea contra nombre, descripción y etiquetas. */
export function recomendarPara(
  recursos: RecursoAgente[], tarea: string, max = 6, maquina?: "mac" | "nube",
): RecursoAgente[] {
  const palabras = sinTildes(tarea).split(/[^a-z0-9]+/).filter((p) => p.length > 3);
  const puntuar = (r: RecursoAgente): number => {
    const heno = sinTildes(`${r.nombre} ${r.descripcion} ${r.etiquetas.join(" ")}`);
    let n = 0;
    for (const p of palabras) if (heno.includes(p)) n += r.etiquetas.some((e) => sinTildes(e).includes(p)) ? 2 : 1;
    return n;
  };
  return recursos
    .filter((r) => (maquina ? disponibleEn(r, maquina) : true))
    .map((r) => ({ r, n: puntuar(r) }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, max)
    .map((x) => x.r);
}

/** Qué variables de entorno le faltan a este recurso para poder usarse. */
export function faltanRequisitos(r: RecursoAgente, variablesPresentes: string[]): string[] {
  return r.requiere.filter((v) => !variablesPresentes.includes(v));
}

/** Señales observadas por el adaptador del entorno; este módulo no las inventa. */
export interface EstadoActualNavegador {
  maquina: "mac" | "nube";
  comprobacionesSuperadas: string[];
}

export interface DiagnosticoViaNavegador {
  recurso: RecursoNavegador;
  disponible: boolean;
  maquinaCompatible: boolean;
  requisitosFaltantes: string[];
}

export interface ConsultaNavegador {
  vias: DiagnosticoViaNavegador[];
  disponibles: RecursoNavegador[];
  viaPreferida: RecursoNavegador | null;
  respuesta: string;
}

/**
 * Responde qué vías están vivas a partir de comprobaciones ya realizadas.
 * La ausencia de evidencia siempre significa «no comprobada», nunca disponible.
 */
export function consultarViasNavegador(
  estado: EstadoActualNavegador,
): ConsultaNavegador {
  const vias = [...RECURSOS_NAVEGADOR, RECURSO_OBSCURA].map((recurso): DiagnosticoViaNavegador => {
    const maquinaCompatible = disponibleEn(recurso, estado.maquina);
    const requisitosFaltantes = faltanRequisitos(
      recurso,
      estado.comprobacionesSuperadas,
    );
    return {
      recurso,
      maquinaCompatible,
      requisitosFaltantes,
      disponible: maquinaCompatible && requisitosFaltantes.length === 0,
    };
  });
  const disponibles = vias.filter((via) => via.disponible).map((via) => via.recurso);
  const respuesta = disponibles.length === 0
    ? "No hay ninguna vía de navegador comprobada como disponible ahora."
    : `Vías de navegador comprobadas ahora: ${disponibles.map((r) => r.nombre).join(", ")}.`;

  return {
    vias,
    disponibles,
    viaPreferida: disponibles[0] ?? null,
    respuesta,
  };
}

/** Todo lo declarado en este módulo, en un solo catálogo. */
export function catalogoDeclarado(): RecursoAgente[] {
  return [
    ...RECURSOS_NAVEGADOR, RECURSO_OBSCURA, ...RECURSOS_ASTRAURA, ...RECURSOS_MCP, ...RECURSOS_ARTCRAFT,
    ...RECURSOS_MEMORIA, ...PROMPTS_BASE, ...RECURSOS_TRADUCCION_PDF, ...RECURSOS_ORDENADOR,
<<<<<<< HEAD
    ...RECURSOS_ESCRITURA, ...RECURSOS_REVISION_CODIGO, ...RECURSOS_LOCALDIVE,
=======
    ...RECURSOS_LLAMAFILE,
>>>>>>> d19fdbafc4 (Ola 1022C · Carril de alta capacidad en la nube · REP-mozilla-ai-llamafile: Integrar mozilla-ai/llamafile en StarSeed OS)
  ];
}
