/**
 * Mando universal: modelo de aparato controlable y configuración de mando.
 */

export type TipoAparato =
  | "tv"
  | "robot"
  | "impresora"
  | "luces"
  | "teclado"
  | "trackpad"
  | "proyector"
  | "otro";

export type Via =
  | "infrarrojo"
  | "bluetooth-hid"
  | "wifi-local"
  | "malla"
  | "serie";

export type AccionMando =
  | { tipo: "tecla"; codigo?: string }
  | { tipo: "comando"; texto: string }
  | { tipo: "ir"; protocolo: string; codigo: string }
  | { tipo: "eje"; eje?: "x" | "y" | "giro" | "velocidad"; min?: number; max?: number };

export interface Boton {
  id: string;
  etiqueta: string;
  accion: AccionMando;
  icono?: string;
}

export interface Mando {
  id: string;
  nombre: string;
  aparato: TipoAparato;
  vias: Via[];
  botones: Boton[];
  version: 1;
}

const validas: readonly Via[] = ["infrarrojo", "bluetooth-hid", "wifi-local", "malla", "serie"];

const VIA_POR_APARETO: Record<TipoAparato, readonly Via[]> = {
  tv: ["infrarrojo", "wifi-local"] as const,
  robot: ["bluetooth-hid", "wifi-local", "malla"] as const,
  impresora: ["wifi-local", "malla"] as const,
  luces: ["wifi-local", "malla"] as const,
  teclado: ["bluetooth-hid"] as const,
  trackpad: ["bluetooth-hid"] as const,
  proyector: ["wifi-local", "malla"] as const,
  otro: ["wifi-local", "malla"] as const,
};

function validarAccion(accion: AccionMando): string[] {
  const errores: string[] = [];
  if (accion.tipo === "tecla") {
    if (accion.codigo && accion.codigo.length > 32) {
      errores.push("código de tecla debe tener ≤ 32 caracteres");
    }
  }
  if (accion.tipo === "comando") {
    if (accion.texto.includes("\n")) {
      errores.push("comando no puede contener saltos de línea");
    }
    if (accion.texto.length > 200) {
      errores.push("texto del comando debe tener ≤ 200 caracteres");
    }
    if (/[\x00-\x1F\x7F]/.test(accion.texto)) {
      errores.push("comando no puede contener caracteres de control");
    }
  }
  if (accion.tipo === "ir") {
    if (!/^[0-9A-Fa-f]{0,16}$/.test(accion.codigo)) {
      errores.push("código IR debe ser hexadecimal y tener ≤ 16 caracteres");
    }
  }
  if (accion.tipo === "eje") {
    if (accion.min !== undefined && accion.max !== undefined && accion.min >= accion.max) {
      errores.push("eje: min debe ser menor que max");
    }
    if ((accion.min !== undefined && !Number.isFinite(accion.min)) || (accion.max !== undefined && !Number.isFinite(accion.max))) {
      errores.push("eje: min y max deben ser números finitos");
    }
  }
  return errores;
}

function validarBoton(boton: Boton, indice: number): string[] {
  const errores: string[] = [];
  if (!/^[a-z0-9-_]{1,32}$/.test(boton.id)) {
    errores.push(`botón ${indice}: id inválido (a-z0-9-_ ≤ 32)`);
  }
  if (boton.etiqueta.length < 1 || boton.etiqueta.length > 24) {
    errores.push(`botón ${indice}: etiqueta debe tener 1..24`);
  }
  const erroresAccion = validarAccion(boton.accion);
  errores.push(...erroresAccion.map((e) => `botón ${indice}: ${e}`));
  return errores;
}

export function validarMando(x: unknown): { ok: true; mando: Mando } | { ok: false; errores: string[] } {
  const errores: string[] = [];
  if (typeof x !== "object" || x === null) {
    return { ok: false, errores: ["El mando debe ser un objeto"] };
  }
  const m = x as Partial<Mando>;
  if (typeof m.nombre !== "string" || m.nombre.length < 1 || m.nombre.length > 60) {
    errores.push("nombre debe tener 1..60 caracteres");
  }
  if (!m.aparato || typeof m.aparato !== "string" || !Object.keys(VIA_POR_APARETO).includes(m.aparato)) {
    errores.push("aparato inválido");
  }
  if (!Array.isArray(m.vias) || m.vias.length < 1 || m.vias.length > 6) {
    errores.push("debe haber entre 1 y 6 vías");
  } else {
    const viasUnicas = new Set(m.vias);
    if (viasUnicas.size !== m.vias.length) {
      errores.push("vías duplicadas");
    }
    for (const via of m.vias) {
      if (!validas.includes(via as Via)) {
        errores.push(`vía inválida: ${via}`);
      }
    }
  }
  if (!Array.isArray(m.botones) || m.botones.length < 1 || m.botones.length > 64) {
    errores.push("debe haber entre 1 y 64 botones");
  } else {
    const ids = new Set<string>();
    for (let i = 0; i < m.botones.length; i++) {
      const errBoton = validarBoton(m.botones[i] as Boton, i);
      errores.push(...errBoton);
      if (ids.has((m.botones[i] as Boton).id)) {
        errores.push(`botón ${i}: id duplicado`);
      }
      ids.add((m.botones[i] as Boton).id);
    }
  }
  if (m.version !== 1) {
    errores.push("versión debe ser 1");
  }
  if (errores.length > 0) {
    return { ok: false, errores };
  }
  return { ok: true, mando: m as Mando };
}

export function nuevoMando(id: string, nombre: string, aparato: TipoAparato): Mando {
  return {
    id,
    nombre,
    aparato,
    vias: [...VIA_POR_APARETO[aparato]] as Via[],
    botones: [],
    version: 1,
  };
}

export function viaPreferida(m: Mando, disponibles: readonly Via[]): Via | null {
  for (const via of m.vias) {
    if (disponibles.includes(via)) {
      return via;
    }
  }
  return null;
}