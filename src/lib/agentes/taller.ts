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
];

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

/* ── Localdive: uso de computadora hablado y local (Apache-2.0) ─────────────
   github.com/EschatiaLabs/localdive se usa como programa aparte: aquí no hay
   código suyo. Solo cabe en Mac, Windows y Linux con 8 GB o más; en lo demás se
   usa desde otro equipo de la persona. Un navegador no puede saber si está
   instalado, así que esta elección nunca lo afirma. */
export type SistemaEscritorio = "mac" | "windows" | "linux";

export interface EquipoLocaldive {
  nombre: string;
  sistema: SistemaEscritorio | null;
  /** Memoria en GB; sin dato, no se descarta el equipo. */
  ramGb?: number;
}

export interface EleccionLocaldive {
  donde: "aqui" | "otro-equipo" | "ninguno";
  equipo: EquipoLocaldive | null;
  /** Explicación para la persona, sin tecnicismos. */
  motivo: string;
}

/** Peso de los modelos de cada perfil (cerebro + vista), según docs/models.md de localdive. */
export const PERFILES_LOCALDIVE = {
  tiny: { ramGb: 8, descargaGb: 3.4 },
  balanced: { ramGb: 16, descargaGb: 6.7 },
} as const;

/** Instalación por sistema; la ejecuta la persona cuando quiere usarlo, nunca el OS. */
export const INSTALAR_LOCALDIVE: Record<SistemaEscritorio, string> = {
  mac: "brew install eschatialabs/tap/localdive",
  windows: "scoop bucket add eschatialabs https://github.com/EschatiaLabs/scoop-bucket; scoop install localdive",
  linux: "npm install -g localdive",
};

/** Sistema de escritorio de un aparato, o `null` si es móvil, tableta, Chromebook o no se sabe. */
export function sistemaEscritorio(plataforma: string, agente = "", tactil = false): SistemaEscritorio | null {
  const t = `${plataforma} ${agente}`.toLowerCase();
  if (/android|iphone|ipad|ipod|\bcros\b|chrome ?os/.test(t)) return null;
  if (/mac/.test(t)) return tactil ? null : "mac"; // el iPad se presenta como Mac, pero es táctil
  if (/\bwin/.test(t)) return "windows";
  return /linux|x11/.test(t) ? "linux" : null;
}

const cabeLocaldive = (e: EquipoLocaldive): boolean =>
  e.sistema !== null && (e.ramGb === undefined || e.ramGb >= PERFILES_LOCALDIVE.tiny.ramGb);

/** Dónde usar localdive: este equipo, el primero de los otros que pueda, o ninguno con su motivo. */
export function elegirLocaldive(aqui: EquipoLocaldive, otros: readonly EquipoLocaldive[] = []): EleccionLocaldive {
  if (cabeLocaldive(aqui)) return { donde: "aqui", equipo: aqui, motivo: "Este equipo puede usar localdive." };
  const porque = aqui.sistema === null
    ? "Localdive solo funciona en Mac, Windows y Linux, no en este aparato."
    : `Localdive necesita al menos ${PERFILES_LOCALDIVE.tiny.ramGb} GB de memoria y este equipo tiene menos.`;
  const otro = otros.find(cabeLocaldive);
  return otro
    ? { donde: "otro-equipo", equipo: otro, motivo: `${porque} Se puede usar desde ${otro.nombre}.` }
    : { donde: "ninguno", equipo: null, motivo: `${porque} Hace falta un equipo tuyo con Mac, Windows o Linux conectado a tu cuenta.` };
}

/** Orden de terminal para un encargo; `soloGuiar` señala los pasos sin tocar nada. */
export function ordenLocaldive(encargo: string, sistema: SistemaEscritorio, soloGuiar = false): string {
  const limpio = encargo.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().replace(/^-+\s*/, "");
  // PowerShell pierde las comillas dobles y trata ’ como comilla simple; en los demás basta cerrar y reabrir.
  const citado = sistema === "windows"
    ? limpio.replace(/["\u2018-\u201b]/g, "'").replace(/'/g, "''")
    : limpio.replace(/'/g, `'\\''`);
  return `localdive do '${citado}'${soloGuiar ? " --show" : ""}`;
}

export const RECURSOS_LOCALDIVE: RecursoAgente[] = [
  {
    id: "os:localdive", tipo: "mcp", origen: "os", maquina: "cualquiera",
    nombre: "Localdive (manejar el equipo con la voz)",
    descripcion: `Escucha, lee la pantalla y maneja ratón y teclado con modelos locales de Ollama, en Mac, Windows y Linux (en Linux, con sesión X11). Un agente del mismo equipo lo usa con «localdive mcp». Los modelos ocupan desde ${PERFILES_LOCALDIVE.tiny.descargaGb} GB y se descargan solo cuando la persona lo prepara.`,
    etiquetas: ["ordenador", "pantalla", "ratón", "teclado", "voz", "mcp", "local"],
    requiere: ["LOCALDIVE_EN_ESTE_EQUIPO"],
    privacidad: "Pantalla y voz se quedan en el equipo con los modelos locales, pero un agente conectado por MCP recibe las capturas y transcripciones: si ese agente vive en la nube, salen del equipo. Las acciones delicadas piden confirmación; nunca se usa --yolo ni --allow-risky.",
    docs: "https://github.com/EschatiaLabs/localdive",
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
  const vias = RECURSOS_NAVEGADOR.map((recurso): DiagnosticoViaNavegador => {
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
    ...RECURSOS_NAVEGADOR, ...RECURSOS_ASTRAURA, ...RECURSOS_MCP, ...RECURSOS_ARTCRAFT,
    ...RECURSOS_MEMORIA, ...PROMPTS_BASE, ...RECURSOS_TRADUCCION_PDF, ...RECURSOS_ORDENADOR,
    ...RECURSOS_LOCALDIVE,
  ];
}
