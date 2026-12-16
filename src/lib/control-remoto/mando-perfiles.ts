export const CLAVE_MANDOS = "starseed.mandos.v1";

export type TipoBoton = "ir" | "comando" | "eje" | "tecla";

export interface Boton {
  id: string;
  etiqueta: string;
  tipo: TipoBoton;
  protocolo?: string;
  codigo?: string;
  eje?: "x" | "y";
  tecla?: string;
}

export interface Mando {
  id: string;
  nombre: string;
  botones: readonly Boton[];
}

export interface PerfilInterfaz {
  id: string;
  nombre: string;
  mandoId: string;
  disposicion: "cuadricula" | "lista" | "cruceta";
  columnas: number;
  tamanoBoton: "chico" | "medio" | "grande";
  vibrar: boolean;
  ocultos: string[];
}

export interface EstadoMandos {
  mandos: Mando[];
  perfiles: PerfilInterfaz[];
  activo: string | null;
}

export interface AlmacenTexto {
  leer(k: string): string | null;
  escribir(k: string, v: string): void;
}

function validarBoton(b: Boton, indice: number): string[] {
  const errores: string[] = [];
  if (!b.id || typeof b.id !== "string") {
    errores.push(`botón ${indice}: id obligatorio`);
  }
  if (!b.etiqueta || typeof b.etiqueta !== "string") {
    errores.push(`botón ${indice}: etiqueta obligatoria`);
  }
  if (!b.tipo || !["ir", "comando", "eje", "tecla"].includes(b.tipo)) {
    errores.push(`botón ${indice}: tipo inválido`);
  }
  if (b.tipo === "eje" && (!b.eje || !["x", "y"].includes(b.eje))) {
    errores.push(`botón ${indice}: eje inválido`);
  }
  return errores;
}

function validarMando(x: unknown): { ok: true; mando: Mando } | { ok: false; errores: string[] } {
  const errores: string[] = [];

  if (typeof x !== "object" || x === null) {
    return { ok: false, errores: ["El mando debe ser un objeto"] };
  }

  const m = x as Partial<Mando>;

  if (!m.id || typeof m.id !== "string") {
    errores.push("id obligatorio");
  }

  if (!m.nombre || typeof m.nombre !== "string") {
    errores.push("nombre obligatorio");
  }

  if (!Array.isArray(m.botones) || m.botones.length < 1) {
    errores.push("debe haber al menos 1 botón");
  } else {
    if (m.botones.length > 64) {
      errores.push("máximo 64 botones");
    }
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

  if (errores.length > 0) return { ok: false, errores };
  return { ok: true, mando: m as Mando };
}

function validarPerfil(p: PerfilInterfaz): { ok: true } | { ok: false; errores: string[] } {
  const errores: string[] = [];

  if (!p.id || typeof p.id !== "string") {
    errores.push("id obligatorio");
  }
  if (!p.nombre || typeof p.nombre !== "string") {
    errores.push("nombre obligatorio");
  }
  if (!p.mandoId || typeof p.mandoId !== "string") {
    errores.push("mandoId obligatorio");
  }
  if (!["cuadricula", "lista", "cruceta"].includes(p.disposicion)) {
    errores.push("disposicion invalida");
  }
  if (p.columnas < 1 || p.columnas > 6) {
    errores.push("columnas debe estar entre 1 y 6");
  }
  if (!["chico", "medio", "grande"].includes(p.tamanoBoton)) {
    errores.push("tamanoBoton invalido");
  }
  if (typeof p.vibrar !== "boolean") {
    errores.push("vibrar debe ser boolean");
  }
  if (!Array.isArray(p.ocultos)) {
    errores.push("ocultos debe ser array");
  }

  if (errores.length > 0) return { ok: false, errores };
  return { ok: true };
}

function leerJSON(a: AlmacenTexto): string | null {
  try {
    const v = a.leer(CLAVE_MANDOS);
    if (v === null) return null;
    return v;
  } catch {
    return null;
  }
}

function guardarJSON(a: AlmacenTexto, v: string): void {
  try {
    a.escribir(CLAVE_MANDOS, v);
  } catch {}
}

export function leerMandos(a: AlmacenTexto): EstadoMandos {
  try {
    const raw = leerJSON(a);
    if (raw === null) return { mandos: [], perfiles: [], activo: null };

    let data: any;
    try {
      data = JSON.parse(raw);
    } catch {
      return { mandos: [], perfiles: [], activo: null };
    }

    if (!data || typeof data !== "object") {
      return { mandos: [], perfiles: [], activo: null };
    }

    const mandos: Mando[] = [];
    const perfiles: PerfilInterfaz[] = [];
    let activo = data.activo ?? null;

    if (Array.isArray(data.mandos)) {
      const maxMandos = 50;
      let count = 0;
      for (const m of data.mandos) {
        if (!m || typeof m !== "object") continue;
        if (count >= maxMandos) break;
        const vr = validarMando(m);
        if (vr.ok) {
          mandos.push({ id: m.id, nombre: m.nombre, botones: m.botones });
          count++;
        }
      }
    }

    if (Array.isArray(data.perfiles)) {
      const maxPerfiles = 100;
      let count = 0;
      for (const p of data.perfiles) {
        if (!p || typeof p !== "object") continue;
        if (count >= maxPerfiles) break;
        const vr = validarPerfil(p as PerfilInterfaz);
        if (!vr.ok) continue;
        const mandoExiste = mandos.some((x) => x.id === p.mandoId);
        if (mandoExiste) {
          perfiles.push({ id: p.id, nombre: p.nombre, mandoId: p.mandoId, disposicion: p.disposicion, columnas: Math.max(1, Math.min(6, p.columnas)), tamanoBoton: p.tamanoBoton, vibrar: p.vibrar, ocultos: p.ocultos });
          count++;
        }
      }
    }

    if (typeof data.activo === "string" && !perfiles.some((x) => x.id === data.activo)) {
      activo = null;
    }

    return { mandos, perfiles, activo };
  } catch {
    return { mandos: [], perfiles: [], activo: null };
  }
}

export function guardarMandos(a: AlmacenTexto, e: EstadoMandos): void {
  try {
    const payload = {
      mandos: e.mandos.map((m) => ({
        id: m.id,
        nombre: m.nombre,
        botones: m.botones,
      })),
      perfiles: e.perfiles.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        mandoId: p.mandoId,
        disposicion: p.disposicion,
        columnas: p.columnas,
        tamanoBoton: p.tamanoBoton,
        vibrar: p.vibrar,
        ocultos: p.ocultos,
      })),
      activo: e.activo,
    };
    guardarJSON(a, JSON.stringify(payload, null, 2));
  } catch {}
}

export function agregarMando(e: EstadoMandos, m: Mando): EstadoMandos {
  const yaExiste = e.mandos.some((x) => x.id === m.id);
  if (yaExiste) return { ...e, mandos: e.mandos.map((x) => x.id === m.id ? m : x) };
  return {
    ...e,
    mandos: [...e.mandos, m],
    perfiles: e.perfiles.filter((p) => p.mandoId !== m.id),
    activo: e.activo && e.activo !== m.id ? e.activo : m.id,
  };
}

export function quitarMando(e: EstadoMandos, id: string): EstadoMandos {
  const nuevoMandos = e.mandos.filter((x) => x.id !== id);
  const nuevosPerfiles = e.perfiles.filter((p) => p.mandoId !== id);
  const nuevoActivo = e.activo === id ? null : e.activo;
  return { mandos: nuevoMandos, perfiles: nuevosPerfiles, activo: nuevoActivo };
}

export function guardarPerfil(e: EstadoMandos, p: PerfilInterfaz): EstadoMandos {
  const mandoExiste = e.mandos.some((x) => x.id === p.mandoId);
  if (!mandoExiste) return e;

  const yaExiste = e.perfiles.some((x) => x.id === p.id);
  const perfiles: PerfilInterfaz[] = yaExiste
    ? e.perfiles.map((x) => x.id === p.id ? p : x)
    : [...e.perfiles, p];

  return { ...e, perfiles };
}

export function activarPerfil(e: EstadoMandos, id: string): EstadoMandos {
  const perfil = e.perfiles.find((p) => p.id === id);
  if (!perfil) return e;
  return { ...e, activo: id };
}

export function perfilActivo(e: EstadoMandos): PerfilInterfaz | null {
  if (!e.activo) return null;
  const perfil = e.perfiles.find((p) => p.id === e.activo);
  return perfil || null;
}

export function exportarMando(m: Mando): string {
  return JSON.stringify(m, null, 2);
}

export function importarMando(texto: string): { ok: true; mando: Mando } | { ok: false; errores: string[] } {
  if (texto.length > 65536) return { ok: false, errores: ["texto excede 64 KiB"] };

  let data: any;
  try {
    data = JSON.parse(texto);
  } catch {
    return { ok: false, errores: ["texto no es JSON valido"] };
  }

  if (!data || typeof data !== "object") {
    return { ok: false, errores: ["objeto invalido"] };
  }

  const vr = validarMando(data);
  if (vr.ok) {
    return { ok: true, mando: vr.mando };
  }
  return { ok: false, errores: vr.errores };
}

