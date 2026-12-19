// ════════════════════════════════════════════════════════════════
// control-directo.ts — Ajustes del control directo de Astraura
// (contrato architecture/control-directo-freefall-1217.md §5-§9).
// Módulo PURO y SSR-safe: tipos, valores por defecto, lectura y
// guardado en localStorage, y funciones puras de fusión de ajustes
// y de perfiles de control (guardar/cargar/compartir).
// ════════════════════════════════════════════════════════════════

export const CONTROL_DIRECTO_KEY = "starseed.astraura.control-directo.v1";

/** Capas del control directo (contrato §5). */
export const CAPAS_CONTROL = ["reflejo", "decisor", "anclaje", "planificador"] as const;
export type CapaId = (typeof CAPAS_CONTROL)[number];

export const CAPA_LABEL: Record<CapaId, string> = {
  reflejo: "Reflejo",
  decisor: "Decisor",
  anclaje: "Anclaje",
  planificador: "Planificador",
};

export const CAPA_DESC: Record<CapaId, string> = {
  reflejo: "Órdenes instantáneas sin modelo (< 5 ms).",
  decisor: "Preguntas cerradas sobre el cuadro actual (< 100 ms).",
  anclaje: "Encontrar el elemento en el árbol de accesibilidad o DOM (< 300 ms).",
  planificador: "Pasos, una línea cada vez (primera línea < 1 s).",
};

/** Dónde corre cada capa (contrato §5). */
export const LUGARES_CAPA = ["esta-neurona", "otra-neurona", "servidor"] as const;
export type LugarCapa = (typeof LUGARES_CAPA)[number];

export const LUGAR_LABEL: Record<LugarCapa, string> = {
  "esta-neurona": "Esta neurona",
  "otra-neurona": "Otra neurona de la malla",
  servidor: "Servidor (público o privado)",
};

/** Modos de control (contrato §2). */
export const MODOS_CONTROL = ["ensayo", "guia", "segundo-plano", "conducir"] as const;
export type ModoControl = (typeof MODOS_CONTROL)[number];

export const MODO_LABEL: Record<ModoControl, string> = {
  ensayo: "Ensayo",
  guia: "Guía",
  "segundo-plano": "Segundo plano",
  conducir: "Conducir",
};

export const MODO_DESC: Record<ModoControl, string> = {
  ensayo: "Planea y no toca nada.",
  guia: "Explica, señala y dibuja, nunca actúa.",
  "segundo-plano": "Actúa en otra app y tu puntero no se mueve.",
  conducir: "Usa el ratón y el teclado reales.",
};

/** Destinos donde puede actuar (contrato §7). */
export const DESTINOS_CONTROL = ["esta-neurona", "cuenta", "nodo-publico", "servidor-privado"] as const;
export type DestinoControl = (typeof DESTINOS_CONTROL)[number];

export const DESTINO_LABEL: Record<DestinoControl, string> = {
  "esta-neurona": "Esta neurona",
  cuenta: "Otra neurona de la cuenta",
  "nodo-publico": "Nodo público",
  "servidor-privado": "Servidor privado",
};

/** Medios de transporte (contrato §5). */
export const MEDIOS_CONTROL = ["auto", "bluetooth", "wifi-direct", "red-local", "capa", "servidor"] as const;
export type MedioControl = (typeof MEDIOS_CONTROL)[number];

export const MEDIO_LABEL: Record<MedioControl, string> = {
  auto: "Automático (el más directo)",
  bluetooth: "Bluetooth",
  "wifi-direct": "Wi-Fi Direct",
  "red-local": "Red local",
  capa: "Capa",
  servidor: "Servidor",
};

/** Acciones de la orbe (contrato §6). */
export const ORBE_ACCIONES = ["control-directo", "chat", "conversacion", "exocortex"] as const;
export type OrbeAccion = (typeof ORBE_ACCIONES)[number];

export const ORBE_ACCION_LABEL: Record<OrbeAccion, string> = {
  "control-directo": "Control directo",
  chat: "Chat",
  conversacion: "Conversación en vivo",
  exocortex: "Exocórtex",
};

/** Nada sale del equipo (contrato §8: «Con solo modelos locales, nada sale del equipo»). */
export interface CapaControl {
  /** Modelo o agente que sirve la capa (p. ej. «Cactus Needle», «BitNet 1.58»). */
  modelo: string;
  /** Dónde corre la capa. */
  lugar: LugarCapa;
  /** true = con esta capa, nada sale del equipo. */
  nadaSale: boolean;
}

export interface AjustesControlDirecto {
  /** Modelo y lugar por capa. */
  capas: Record<CapaId, CapaControl>;
  /** Modo por defecto al pulsar la orbe (contrato §6: primero un ensayo). */
  modoDefecto: ModoControl;
  /** Confirmaciones por destino (contrato §8). Esc dos veces y «tu entrada gana» siempre activos. */
  confirmar: Record<DestinoControl, boolean>;
  /** Destinos permitidos para actuar. */
  destinos: DestinoControl[];
  /** Medio de transporte. */
  medio: MedioControl;
  /** Acción al pulsar y mantener la orbe. */
  orbe: { pulsar: OrbeAccion; mantener: OrbeAccion };
  /** Perfiles de control guardados (compartibles). */
  perfiles: PerfilControl[];
  /** Nombre del perfil activo, si lo hay. */
  perfilActivo?: string;
}

/** Perfil de control: modelo por capa, modo, confirmaciones, destinos y medio (contrato §10). */
export interface PerfilControl {
  nombre: string;
  ajustes: Pick<AjustesControlDirecto, "capas" | "modoDefecto" | "confirmar" | "destinos" | "medio">;
  /** Marca de tiempo (ms). */
  en?: number;
  /** Origen: local o compartido por otra neurona de la cuenta. */
  origen?: "local" | "compartido";
}

export const CAPA_DEFECTO: CapaControl = {
  modelo: "",
  lugar: "esta-neurona",
  nadaSale: true,
};

export const AJUSTES_DEFECTO: AjustesControlDirecto = {
  capas: {
    reflejo: { modelo: "Órdenes instantáneas (sin modelo)", lugar: "esta-neurona", nadaSale: true },
    decisor: { modelo: "Cactus Needle", lugar: "esta-neurona", nadaSale: true },
    anclaje: { modelo: "Árbol de accesibilidad / DOM", lugar: "esta-neurona", nadaSale: true },
    planificador: { modelo: "Laya", lugar: "esta-neurona", nadaSale: true },
  },
  modoDefecto: "ensayo",
  confirmar: {
    "esta-neurona": true,
    cuenta: true,
    "nodo-publico": true,
    "servidor-privado": true,
  },
  destinos: ["esta-neurona"],
  medio: "auto",
  orbe: { pulsar: "control-directo", mantener: "chat" },
  perfiles: [],
};

/** Fusiona ajustes guardados (posiblemente parciales) con los de defecto. Pura. */
export function fusionarAjustes(guardado: unknown): AjustesControlDirecto {
  const d = AJUSTES_DEFECTO;
  if (!guardado || typeof guardado !== "object") return { ...d, capas: { ...d.capas }, confirmar: { ...d.confirmar }, destinos: [...d.destinos] };
  const g = guardado as Partial<AjustesControlDirecto>;
  const capas = { ...d.capas };
  for (const capa of CAPAS_CONTROL) {
    const c = g.capas?.[capa];
    if (c && typeof c === "object") capas[capa] = { ...CAPA_DEFECTO, ...c };
  }
  const confirmar = { ...d.confirmar };
  for (const destino of DESTINOS_CONTROL) {
    const v = g.confirmar?.[destino];
    if (typeof v === "boolean") confirmar[destino] = v;
  }
  const destinos = Array.isArray(g.destinos)
    ? g.destinos.filter((x): x is DestinoControl => (DESTINOS_CONTROL as readonly string[]).includes(x))
    : [...d.destinos];
  const orbe = {
    pulsar: (g.orbe && (ORBE_ACCIONES as readonly string[]).includes(g.orbe.pulsar) ? g.orbe.pulsar : d.orbe.pulsar) as OrbeAccion,
    mantener: (g.orbe && (ORBE_ACCIONES as readonly string[]).includes(g.orbe.mantener) ? g.orbe.mantener : d.orbe.mantener) as OrbeAccion,
  };
  return {
    capas,
    modoDefecto: (MODOS_CONTROL as readonly string[]).includes(g.modoDefecto as ModoControl) ? (g.modoDefecto as ModoControl) : d.modoDefecto,
    confirmar,
    destinos: destinos.length > 0 ? destinos : [...d.destinos],
    medio: (MEDIOS_CONTROL as readonly string[]).includes(g.medio as MedioControl) ? (g.medio as MedioControl) : d.medio,
    orbe,
    perfiles: Array.isArray(g.perfiles) ? g.perfiles.filter((p): p is PerfilControl => !!(p && typeof p === "object" && typeof p.nombre === "string")) : [],
    perfilActivo: typeof g.perfilActivo === "string" ? g.perfilActivo : undefined,
  };
}

/** Lee los ajustes de control directo de este dispositivo (SSR-safe). */
export function leerControlDirecto(): AjustesControlDirecto {
  if (typeof window === "undefined") return fusionarAjustes(null);
  try {
    const raw = window.localStorage.getItem(CONTROL_DIRECTO_KEY);
    if (!raw) return fusionarAjustes(null);
    return fusionarAjustes(JSON.parse(raw));
  } catch {
    return fusionarAjustes(null);
  }
}

/** Guarda un parche de ajustes y dispara el evento de sincronización. SSR-safe. */
export function guardarControlDirecto(parche: Partial<AjustesControlDirecto>): AjustesControlDirecto {
  const next = fusionarAjustes({ ...leerControlDirecto(), ...parche });
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONTROL_DIRECTO_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent(CONTROL_DIRECTO_EVENTO));
    } catch { /* defensivo */ }
  }
  return next;
}

/** Evento de cambio de ajustes de control directo. */
export const CONTROL_DIRECTO_EVENTO = "starseed:astraura-control-directo";

/**
 * Extrae del estado actual los ajustes que forman un perfil (capas, modo,
 * confirmaciones, destinos y medio). Pura.
 */
export function aPerfil(nombre: string, a: AjustesControlDirecto): PerfilControl {
  return {
    nombre,
    ajustes: {
      capas: { ...a.capas },
      modoDefecto: a.modoDefecto,
      confirmar: { ...a.confirmar },
      destinos: [...a.destinos],
      medio: a.medio,
    },
    en: Date.now(),
    origen: "local",
  };
}

/**
 * Restaura un perfil sobre los ajustes actuales: solo las claves del perfil
 * (capas, modo, confirmaciones, destinos y medio); la orbe y el nombre del
 * perfil activo se quedan como estaban. Pura.
 */
export function desdePerfil(perfil: PerfilControl, a: AjustesControlDirecto): AjustesControlDirecto {
  return fusionarAjustes({ ...a, ...perfil.ajustes, perfilActivo: perfil.nombre });
}

/**
 * Prepara un perfil para COMPARTIR: copia serializable sin marcas locales
 * (sin fecha ni origen). Pura.
 */
export function perfilCompartible(perfil: PerfilControl): PerfilControl {
  return { nombre: perfil.nombre, ajustes: { ...perfil.ajustes, capas: { ...perfil.ajustes.capas } }, origen: "compartido" };
}
