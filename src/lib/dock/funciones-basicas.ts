// src/lib/dock/funciones-basicas.ts
/**
 * FUNCIONES BÁSICAS DEL DOCK — catálogo puro, configuración por perfil y persistencia (Ola 1217b).
 * ════════════════════════════════════════════════════════════════════════════
 * Módulo SIN React: tipos, catálogo, defaults, carga/guardado con validación
 * (mismo patrón que normalizeDockState de dock-defaults.ts) y movimiento entre
 * zonas. Lo usan el editor del dock y la capa de persistencia/sync.
 */

import type { repetirRutina, Rutina } from "@/lib/control-directo/rutinas";

export type ZonaDock = "izquierda" | "centro" | "derecha";

/** Una rutina guardada del control directo (FTA1221G): `rutina:<nombre>`. */
export type AccionRutina = `rutina:${string}`;

export type AccionBasica =
  | AccionRutina
  | "atras"
  | "adelante"
  | "deshacer"
  | "rehacer"
  | "portapapeles"
  | "editor"
  | "control-directo"
  | "captura"
  | "buscar"
  | "nota-rapida"
  | "cursor";

export interface FuncionBasica {
  id: AccionBasica;
  etiqueta: string;
  icono: string; // nombre de icono de lucide-react
  accion: AccionBasica;
}

export interface ConfigFuncionBasica {
  id: AccionBasica;
  visible: boolean;
  zona: ZonaDock;
  orden: number;
  iconoPersonalizado?: string;
}

export interface PerfilFuncionesBasicas {
  version: number;
  funciones: ConfigFuncionBasica[];
}

export const FUNCIONES_STORAGE_KEY = "starseed.dock.funciones-basicas.v1";
/**
 * v2 (DCK1220A): iconos propios de cada función (antes Atrás, Deshacer y Portapapeles
 * caían al icono genérico de rejilla porque sus claves no estaban en DOCK_ICON_MAP) y
 * «Editor» pasa a ser «Editar funciones». La migración conserva lo que eligió el usuario
 * (visible, zona, orden) y suelta solo los iconos viejos de la v1 que no se veían.
 */
export const FUNCIONES_DEFAULTS_VERSION = 4;
/**
 * v3 (DCK1220B): orden pedido por Maggasukha el 20-12 — «Editar funciones» primero a la
 * izquierda, luego Portapapeles y, a su derecha, Atrás, Deshacer y Rehacer. Solo se
 * reordena a quien conservaba el orden de fábrica viejo; un orden elegido a mano se respeta.
 * v4 (CUR1221B): llega «Cursor y clic» (oculta de fábrica); la fusión la añade sin tocar lo demás.
 */
const ORDEN_IZQUIERDA_V2: AccionBasica[] = ["atras", "deshacer", "rehacer", "portapapeles", "editor"];

/** Iconos que fijaba la v1 y que no existían en el dock (caían a la rejilla). */
const ICONOS_V1: Partial<Record<AccionBasica, string>> = {
  atras: "ArrowLeft",
  adelante: "ArrowRight",
  deshacer: "RotateCcw",
  rehacer: "RotateCw",
  portapapeles: "Clipboard",
  editor: "PenLine",
};

/**
 * Catálogo canónico de funciones básicas (fuente única de verdad). Tras las de fábrica lleva una
 * entrada por rutina guardada, que `loadFuncionesBasicas` pone al día (FTA1221G).
 */
export const CATALOGO_FUNCIONES_BASICAS: FuncionBasica[] = [
  { id: "atras", etiqueta: "Atrás", icono: "ArrowLeft", accion: "atras" },
  { id: "adelante", etiqueta: "Adelante", icono: "ArrowRight", accion: "adelante" },
  { id: "deshacer", etiqueta: "Deshacer", icono: "Undo2", accion: "deshacer" },
  { id: "rehacer", etiqueta: "Rehacer", icono: "Redo2", accion: "rehacer" },
  { id: "portapapeles", etiqueta: "Portapapeles", icono: "ClipboardList", accion: "portapapeles" },
  { id: "editor", etiqueta: "Editar funciones", icono: "SlidersHorizontal", accion: "editor" },
  { id: "control-directo", etiqueta: "Control directo", icono: "MousePointer", accion: "control-directo" },
  { id: "captura", etiqueta: "Captura", icono: "Camera", accion: "captura" },
  { id: "buscar", etiqueta: "Buscar", icono: "Search", accion: "buscar" },
  { id: "nota-rapida", etiqueta: "Nota rápida", icono: "FileText", accion: "nota-rapida" },
  { id: "cursor", etiqueta: "Cursor y clic", icono: "MousePointerClick", accion: "cursor" },
];

/** Configuración por defecto (v3): editor, portapapeles, atrás, deshacer y rehacer a la izquierda. */
export const CONFIG_DEFAULTS: ConfigFuncionBasica[] = [
  { id: "editor", visible: true, zona: "izquierda", orden: 0 },
  { id: "portapapeles", visible: true, zona: "izquierda", orden: 1 },
  { id: "atras", visible: true, zona: "izquierda", orden: 2 },
  { id: "deshacer", visible: true, zona: "izquierda", orden: 3 },
  { id: "rehacer", visible: true, zona: "izquierda", orden: 4 },
  { id: "adelante", visible: false, zona: "izquierda", orden: 5 },
  { id: "control-directo", visible: false, zona: "centro", orden: 0 },
  { id: "captura", visible: false, zona: "derecha", orden: 0 },
  { id: "buscar", visible: false, zona: "derecha", orden: 1 },
  { id: "nota-rapida", visible: false, zona: "derecha", orden: 2 },
  { id: "cursor", visible: false, zona: "derecha", orden: 3 },
];

function isConfigValida(cfg: unknown): cfg is ConfigFuncionBasica {
  if (!cfg || typeof cfg !== "object") return false;
  const c = cfg as Record<string, unknown>;
  return (
    typeof c.id === "string" &&
    typeof c.visible === "boolean" &&
    typeof c.zona === "string" &&
    ["izquierda", "centro", "derecha"].includes(c.zona) &&
    typeof c.orden === "number" &&
    Number.isFinite(c.orden) &&
    (c.iconoPersonalizado === undefined || typeof c.iconoPersonalizado === "string")
  );
}

function isPerfilValido(perfil: unknown): perfil is PerfilFuncionesBasicas {
  if (!perfil || typeof perfil !== "object") return false;
  const p = perfil as Record<string, unknown>;
  return (
    typeof p.version === "number" &&
    Number.isFinite(p.version) &&
    Array.isArray(p.funciones) &&
    p.funciones.every(isConfigValida)
  );
}

export function parseFuncionesPayload(input: unknown): { config: ConfigFuncionBasica[] | null; version: number } {
  let value: unknown = input;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return { config: null, version: 0 };
    }
  }
  if (isPerfilValido(value)) {
    return { config: value.funciones, version: value.version };
  }
  // Formato legacy: array plano de configs
  if (Array.isArray(value) && value.every(isConfigValida)) {
    return { config: value, version: 0 };
  }
  return { config: null, version: 0 };
}

export function normalizarConfigFunciones(input: unknown): {
  config: ConfigFuncionBasica[];
  changed: boolean;
  hadConfig: boolean;
} {
  const { config, version } = parseFuncionesPayload(input);

  if (!config) {
    return { config: CONFIG_DEFAULTS.map((c) => ({ ...c })), changed: false, hadConfig: false };
  }

  // Payload ya al día: se respeta íntegro.
  if (version >= FUNCIONES_DEFAULTS_VERSION) {
    return { config, changed: false, hadConfig: true };
  }

  // Payload viejo: fusionar con defaults, manteniendo personalizaciones del usuario.
  const defaultsMap = new Map(CONFIG_DEFAULTS.map((c) => [c.id, c]));
  const userMap = new Map(config.map((c) => [c.id, c]));

  const fusionados: ConfigFuncionBasica[] = [];
  for (const def of CONFIG_DEFAULTS) {
    const user = userMap.get(def.id);
    if (user) {
      const fusion: ConfigFuncionBasica = { ...def, ...user };
      // (DCK1220A) Un icono «personalizado» igual al que traía la v1 no lo eligió nadie: se suelta.
      if (version < 2 && fusion.iconoPersonalizado && fusion.iconoPersonalizado === ICONOS_V1[def.id]) {
        delete fusion.iconoPersonalizado;
      }
      fusionados.push(fusion);
    } else {
      fusionados.push({ ...def });
    }
  }

  // (FTA1221G) Las rutinas no están en los defaults: se conserva lo que eligió la cuenta.
  fusionados.push(...config.filter((c) => esAccionRutina(c.id)));

  // (DCK1220B) Quien seguía con el orden de fábrica de la v2 en la izquierda pasa al nuevo.
  if (version < 3) {
    const izquierda = fusionados
      .filter((c) => c.zona === "izquierda" && ORDEN_IZQUIERDA_V2.includes(c.id))
      .sort((a, b) => a.orden - b.orden)
      .map((c) => c.id);
    const deFabrica = izquierda.length === ORDEN_IZQUIERDA_V2.length && izquierda.every((id, i) => id === ORDEN_IZQUIERDA_V2[i]);
    if (deFabrica) {
      for (const c of fusionados) {
        const def = defaultsMap.get(c.id);
        if (def && c.zona === "izquierda" && ORDEN_IZQUIERDA_V2.includes(c.id)) c.orden = def.orden;
      }
    }
  }

  return { config: fusionados, changed: true, hadConfig: true };
}

export function toFuncionesPayload(config: ConfigFuncionBasica[], version = FUNCIONES_DEFAULTS_VERSION): PerfilFuncionesBasicas {
  return { version, funciones: config };
}

// ── Rutinas guardadas (FTA1221G) ─────────────────────────────────────────────
// Viven aquí y no en `control-directo/rutinas.ts` porque el dock las lee al montarse y ese
// módulo arrastra el motor entero, que solo se carga al activar una.

export const RUTINAS_STORAGE_KEY = "starseed.control-directo.rutinas.v1";

export function esAccionRutina(id: string): id is AccionRutina {
  return id.startsWith("rutina:");
}

function esRutina(r: unknown): r is Rutina {
  if (!r || typeof r !== "object") return false;
  const { nombre, pasos } = r as Record<string, unknown>;
  return typeof nombre === "string" && nombre !== "" && Array.isArray(pasos) && pasos.every((p) => typeof p === "string");
}

function leerRutinas(): Rutina[] {
  if (typeof window === "undefined") return [];
  try {
    const guardadas: unknown = JSON.parse(window.localStorage.getItem(RUTINAS_STORAGE_KEY) ?? "[]");
    return Array.isArray(guardadas) ? guardadas.filter(esRutina) : [];
  } catch {
    return [];
  }
}

/** Guarda una rutina en esta neurona (el mismo nombre la sustituye) y avisa al dock. `false` si no se pudo. */
export function guardarRutina(rutina: Rutina): boolean {
  if (typeof window === "undefined" || !esRutina(rutina)) return false;
  try {
    const otras = leerRutinas().filter((r) => r.nombre !== rutina.nombre);
    window.localStorage.setItem(RUTINAS_STORAGE_KEY, JSON.stringify([...otras, rutina]));
  } catch {
    return false;
  }
  window.dispatchEvent(new Event("starseed:dock"));
  return true;
}

/** Pone al día las entradas del catálogo y añade, ocultas, las rutinas que la configuración aún no tiene. */
export function conRutinas(config: ConfigFuncionBasica[]): ConfigFuncionBasica[] {
  const entradas = leerRutinas().map(({ nombre }): FuncionBasica => {
    const id: AccionRutina = `rutina:${nombre}`;
    return { id, etiqueta: `Rutina: ${nombre}`, icono: "RotateCw", accion: id };
  });
  const deFabrica = CATALOGO_FUNCIONES_BASICAS.filter((f) => !esAccionRutina(f.id));
  CATALOGO_FUNCIONES_BASICAS.splice(0, CATALOGO_FUNCIONES_BASICAS.length, ...deFabrica, ...entradas);
  const enCentro = config.filter((c) => c.zona === "centro").length;
  const nuevas = entradas.filter((e) => !config.some((c) => c.id === e.id));
  return [...config, ...nuevas.map((e, i): ConfigFuncionBasica => ({ id: e.id, visible: false, zona: "centro", orden: enCentro + i }))];
}

/** Abre la caja del control directo y ensaya la rutina (no toca nada). Devuelve qué pasó, para decirlo. */
export async function activarRutina(
  id: AccionRutina,
  abrirCaja: () => void,
  repetir: typeof repetirRutina = async (r, o) => (await import("@/lib/control-directo/rutinas")).repetirRutina(r, o),
): Promise<string> {
  const rutina = leerRutinas().find((r) => `rutina:${r.nombre}` === id);
  if (!rutina) return "Esa rutina ya no está guardada en esta neurona.";
  abrirCaja();
  const { final, mensaje } = await repetir(rutina, { modo: "ensayo" });
  return `Ensayo de «${rutina.nombre}», sin tocar nada: ${final === "done" ? "recorrí todos los pasos." : mensaje}`;
}

export function loadFuncionesBasicas(): ConfigFuncionBasica[] {
  return conRutinas(leerConfigGuardada());
}

function leerConfigGuardada(): ConfigFuncionBasica[] {
  if (typeof window === "undefined") return CONFIG_DEFAULTS.map((c) => ({ ...c }));
  try {
    const raw = window.localStorage.getItem(FUNCIONES_STORAGE_KEY);
    const { config, changed } = normalizarConfigFunciones(raw);
    if (changed) {
      window.localStorage.setItem(FUNCIONES_STORAGE_KEY, JSON.stringify(toFuncionesPayload(config)));
    }
    return config;
  } catch {
    return CONFIG_DEFAULTS.map((c) => ({ ...c }));
  }
}

export function saveFuncionesBasicas(config: ConfigFuncionBasica[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(FUNCIONES_STORAGE_KEY, JSON.stringify(toFuncionesPayload(config)));
  } catch {
    // cuota llena o storage bloqueado
  }
}

export function resetFuncionesBasicas() {
  saveFuncionesBasicas(CONFIG_DEFAULTS.map((c) => ({ ...c })));
}

/** Mueve una función a otra zona y/o posición. */
export function moverFuncion(
  config: ConfigFuncionBasica[],
  id: AccionBasica,
  zona: ZonaDock,
  orden: number
): ConfigFuncionBasica[] {
  const idx = config.findIndex((c) => c.id === id);
  if (idx < 0) return config;

  const actual = config[idx];
  if (actual.zona === zona && actual.orden === orden) return config;

  const zonaOrigen = actual.zona;
  const mismoZona = zonaOrigen === zona;

  // Items de la zona de origen (sin el item movido), reordenados
  const origenItems = config
    .filter((c) => c.zona === zonaOrigen && c.id !== id)
    .sort((a, b) => a.orden - b.orden)
    .map((c, i) => ({ ...c, orden: i }));

  let nuevosDestino: ConfigFuncionBasica[];
  if (mismoZona) {
    // Reordenar dentro de la misma zona: insertar en la posición
    const clampedOrden = Math.max(0, Math.min(orden, origenItems.length));
    const nuevoItem = { ...actual, zona, orden: clampedOrden };
    nuevosDestino = [...origenItems.slice(0, clampedOrden), nuevoItem, ...origenItems.slice(clampedOrden)]
      .map((c, i) => ({ ...c, orden: i }));
  } else {
    // Mover a zona distinta
    const destinoItems = config
      .filter((c) => c.zona === zona)
      .sort((a, b) => a.orden - b.orden);
    const clampedOrden = Math.max(0, Math.min(orden, destinoItems.length));
    const nuevoItem = { ...actual, zona, orden: clampedOrden };
    nuevosDestino = [...destinoItems.slice(0, clampedOrden), nuevoItem, ...destinoItems.slice(clampedOrden)]
      .map((c, i) => ({ ...c, orden: i }));
  }

  // Reconstruir config completa
  const otrasZonas = config.filter((c) => c.zona !== zonaOrigen && c.zona !== zona);
  const zonasConCambios = mismoZona ? nuevosDestino : [...origenItems, ...nuevosDestino];
  return [...otrasZonas, ...zonasConCambios].sort((a, b) => {
    const zonaOrder = { izquierda: 0, centro: 1, derecha: 2 };
    const zDiff = zonaOrder[a.zona] - zonaOrder[b.zona];
    return zDiff !== 0 ? zDiff : a.orden - b.orden;
  });
}

/** Reordena una función dentro de su zona actual. */
export function reordenarFuncion(config: ConfigFuncionBasica[], id: AccionBasica, nuevoOrden: number): ConfigFuncionBasica[] {
  const item = config.find((c) => c.id === id);
  if (!item) return config;
  return moverFuncion(config, id, item.zona, nuevoOrden);
}

/** Alterna la visibilidad de una función. */
export function toggleVisible(config: ConfigFuncionBasica[], id: AccionBasica): ConfigFuncionBasica[] {
  const idx = config.findIndex((c) => c.id === id);
  if (idx < 0) return config;
  const actual = config[idx];
  if (actual.visible === false && actual.orden === undefined) {
    // Si se enciende por primera vez, ponerla al final de su zona
    const zonaItems = config.filter((c) => c.zona === actual.zona && c.visible).length;
    return config.map((c) => (c.id === id ? { ...c, visible: true, orden: zonaItems } : c));
  }
  return config.map((c) => (c.id === id ? { ...c, visible: !c.visible } : c));
}

/** Cambia el icono personalizado de una función. */
export function setIconoPersonalizado(config: ConfigFuncionBasica[], id: AccionBasica, icono: string | undefined): ConfigFuncionBasica[] {
  return config.map((c) => (c.id === id ? { ...c, iconoPersonalizado: icono } : c));
}

/** Obtiene el icono efectivo (personalizado o del catálogo). */
export function getIconoEfectivo(config: ConfigFuncionBasica[], id: AccionBasica): string {
  const cfg = config.find((c) => c.id === id);
  const catalogo = CATALOGO_FUNCIONES_BASICAS.find((c) => c.id === id);
  return cfg?.iconoPersonalizado ?? catalogo?.icono ?? "LayoutGrid";
}

/** Obtiene las funciones visibles de una zona, ordenadas. */
export function getFuncionesZona(config: ConfigFuncionBasica[], zona: ZonaDock): ConfigFuncionBasica[] {
  return config
    .filter((c) => c.zona === zona && c.visible)
    .sort((a, b) => a.orden - b.orden);
}

/** Icono que pinta el dock: el personalizado si existe en el mapa de iconos, si no el del catálogo. */
export function iconoParaDock(cfg: ConfigFuncionBasica, iconosValidos: readonly string[]): string {
  const catalogo = CATALOGO_FUNCIONES_BASICAS.find((c) => c.id === cfg.id)?.icono ?? "LayoutGrid";
  const propio = cfg.iconoPersonalizado;
  return propio && iconosValidos.includes(propio) ? propio : catalogo;
}

// ── Estado honesto de cada función (DCK1220A) ────────────────────────────────
// Una función que no puede hacer nada aquí se DESACTIVA con un título que dice por qué;
// nunca se queda un botón que no hace nada en silencio.

export interface LadoDeshacer {
  posible: boolean;
  donde?: string;
  motivo?: string;
}

export interface ContextoFunciones {
  /** Hay una página anterior en esta sesión. */
  puedeAtras: boolean;
  /** Hay una página siguiente (si el navegador no lo sabe, true). */
  puedeAdelante: boolean;
  deshacer: LadoDeshacer;
  rehacer: LadoDeshacer;
  /** El medio permite escribir en el portapapeles (contexto seguro + API). */
  portapapeles: boolean;
}

export interface EstadoFuncion {
  habilitada: boolean;
  /** Texto del `title`/`aria-label`: qué hace, o por qué no puede ahora. */
  titulo: string;
}

/** Destinos de las funciones que abren una página del OS. */
export const RUTAS_FUNCIONES: Partial<Record<AccionBasica, string>> = {
  captura: "/camara",
  buscar: "/hub?tab=buscador",
  "nota-rapida": "/documentos",
  cursor: "/cuenta#cursor",
};

export function estadoFuncionBasica(id: AccionBasica, ctx: ContextoFunciones): EstadoFuncion {
  if (esAccionRutina(id)) {
    return { habilitada: true, titulo: `Rutina: ${id.slice("rutina:".length)} (la ensaya sin tocar nada y abre el control directo)` };
  }
  switch (id) {
    case "atras":
      return ctx.puedeAtras
        ? { habilitada: true, titulo: "Atrás: volver a la página anterior" }
        : { habilitada: false, titulo: "Atrás: no hay página anterior en esta sesión" };
    case "adelante":
      return ctx.puedeAdelante
        ? { habilitada: true, titulo: "Adelante: ir a la página siguiente" }
        : { habilitada: false, titulo: "Adelante: no hay página siguiente" };
    case "deshacer":
      return ctx.deshacer.posible
        ? { habilitada: true, titulo: `Deshacer${ctx.deshacer.donde ? ` · ${ctx.deshacer.donde}` : ""}` }
        : { habilitada: false, titulo: `Deshacer: ${(ctx.deshacer.motivo ?? "No hay nada que deshacer").toLowerCase()}` };
    case "rehacer":
      return ctx.rehacer.posible
        ? { habilitada: true, titulo: `Rehacer${ctx.rehacer.donde ? ` · ${ctx.rehacer.donde}` : ""}` }
        : { habilitada: false, titulo: `Rehacer: ${(ctx.rehacer.motivo ?? "No hay nada que rehacer").toLowerCase()}` };
    case "portapapeles":
      // El historial se ve siempre; lo que depende del medio es volver a copiar desde él.
      return ctx.portapapeles
        ? { habilitada: true, titulo: "Portapapeles: lo que has copiado en StarSeed" }
        : { habilitada: true, titulo: "Portapapeles: lo copiado en StarSeed (este navegador no deja volver a copiarlo desde aquí sin conexión segura)" };
    case "editor":
      return { habilitada: true, titulo: "Editar funciones: elige cuáles se ven en el dock y dónde" };
    case "control-directo":
      // FOR1221A: abre la misma caja del control directo que el orbe (el primer uso es un ensayo).
      return { habilitada: true, titulo: "Control directo de Astraura: pídele que haga algo en la pantalla (el primer uso es un ensayo)" };
    case "captura":
      return { habilitada: true, titulo: "Captura: abrir la Cámara" };
    case "buscar":
      return { habilitada: true, titulo: "Buscar en la red" };
    case "nota-rapida":
      return { habilitada: true, titulo: "Nota rápida: abrir Documentos" };
    case "cursor":
      return { habilitada: true, titulo: "Cursor y clic: elegir el cursor, la animación del clic y sus ajustes en esta neurona" };
    default: {
      const nunca: never = id;
      return { habilitada: false, titulo: `Función desconocida: ${String(nunca)}` };
    }
  }
}
