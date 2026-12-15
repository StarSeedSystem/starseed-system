import { validarMando } from "./mando-modelo";

export const CLAVE_MANDOS = "starseed.mandos.v1";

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

export interface Mando {
  id: string;
  nombre: string;
  botones: readonly {
    id: string;
    etiqueta: string;
    tipo: "ir" | "comando" | "eje" | "tecla";
    protocolo?: string;
    codigo?: string;
    eje?: "x" | "y";
    tecla?: string;
  }[];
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

export function leerMandos(a: AlmacenTexto): EstadoMandos {
  try {
    const texto = a.leer(CLAVE_MANDOS);
    if (!texto) return { mandos: [], perfiles: [], activo: null };

    const datos = JSON.parse(texto);
    if (!datos || typeof datos !== "object") return { mandos: [], perfiles: [], activo: null };

    const mandosValidos: Mando[] = [];
    const seenMandoIds = new Set<string>();

    for (const m of (datos.mandos || [])) {
      const validacion = validarMando(m);
      if (validacion.ok && !seenMandoIds.has(m.id)) {
        seenMandoIds.add(m.id);
        mandosValidos.push(m);
      }
    }

    const mandosIds = new Set(mandosValidos.map((m) => m.id));

    const perfilesValidos: PerfilInterfaz[] = [];
    const seenPerfilIds = new Set<string>();

    for (const p of (datos.perfiles || [])) {
      if (
        !p.id ||
        typeof p.id !== "string" ||
        seenPerfilIds.has(p.id)
      ) {
        continue;
      }
      seenPerfilIds.add(p.id);

      if (!p.mandoId || !mandosIds.has(p.mandoId)) {
        continue;
      }

      const columnas = Math.max(1, Math.min(6, p.columnas || 1));
      const perfilRecortado: PerfilInterfaz = {
        id: p.id,
        nombre: p.nombre || "",
        mandoId: p.mandoId,
        disposicion: p.disposicion || "cuadricula",
        columnas,
        tamanoBoton: p.tamanoBoton || "chico",
        vibrar: p.vibrar !== undefined ? p.vibrar : false,
        ocultos: p.ocultos || [],
      };
      perfilesValidos.push(perfilRecortado);
    }

    const activoValido = datos.activo
      ? mandosIds.has(datos.activo)
        ? datos.activo
        : null
      : null;

    const perfilesFiltrados: PerfilInterfaz[] = [];
    const perfilesActivos = new Set(mandosValidos.map((m) => m.id));

    for (const p of perfilesValidos) {
      if (perfilesActivos.has(p.mandoId)) {
        perfilesFiltrados.push(p);
      }
    }

    return {
      mandos: mandosValidos.length > 50 ? mandosValidos.slice(0, 50) : mandosValidos,
      perfiles: perfilesFiltrados.length > 100 ? perfilesFiltrados.slice(0, 100) : perfilesFiltrados,
      activo: activoValido,
    };
  } catch {
    return { mandos: [], perfiles: [], activo: null };
  }
}

export function guardarMandos(_a: AlmacenTexto, e: EstadoMandos): void {
  try {
    const datos = {
      mandos: e.mandos.map((m) => ({ id: m.id, nombre: m.nombre, botones: m.botones })),
      perfiles: e.perfiles,
      activo: e.activo,
    };
    _a.escribir(CLAVE_MANDOS, JSON.stringify(datos));
  } catch {
    /* Silencioso */
  }
}

export function agregarMando(e: EstadoMandos, m: Mando): EstadoMandos {
  const mandos = e.mandos.filter((existing) => existing.id !== m.id);
  mandos.push(m);
  const perfiles = e.perfiles.filter(
    (p) => p.mandoId !== m.id && !m.id.includes(p.mandoId)
  );
  const activo = e.activo === m.id ? m.id : e.activo;
  return { mandos, perfiles, activo };
}

export function quitarMando(e: EstadoMandos, id: string): EstadoMandos {
  const mandos = e.mandos.filter((m) => m.id !== id);
  const perfiles = e.perfiles.filter((p) => p.mandoId !== id);
  const activo =
    e.activo === id ? null : (e.mandos.some((m) => m.id === id) ? id : e.activo);
  return { mandos, perfiles, activo };
}

export function guardarPerfil(e: EstadoMandos, p: PerfilInterfaz): EstadoMandos {
  const perfiles = [...e.perfiles];
  const idx = perfiles.findIndex((existing) => existing.id === p.id);
  if (idx >= 0) {
    perfiles[idx] = p;
  } else {
    perfiles.push(p);
  }
  return { ...e, perfiles };
}

export function activarPerfil(e: EstadoMandos, id: string): EstadoMandos {
  const perfiles = [...e.perfiles];
  for (const p of perfiles) {
    if (p.id === id) {
      return { ...e, activo: p.mandoId, perfiles };
    }
  }
  return e;
}

export function perfilActivo(e: EstadoMandos): PerfilInterfaz | null {
  if (!e.activo) return null;
  const mando = e.mandos.find((m) => m.id === e.activo);
  if (!mando) return null;
  const perfil = e.perfiles.find((p) => p.mandoId === e.activo);
  return perfil || null;
}

export function exportarMando(m: Mando): string {
  return JSON.stringify(m, null, 2);
}

export function importarMando(texto: string): {
  ok: true;
  mando: Mando;
} | {
  ok: false;
  errores: string[];
} {
  if (texto.length > 65536) {
    return { ok: false, errores: ["Texto excede el límite de 64 KiB"] };
  }

  try {
    const parsed = JSON.parse(texto);
    let mandos: Mando[];

    if (Array.isArray(parsed)) {
      mandos = parsed;
    } else if (parsed && typeof parsed === "object" && parsed !== null && "id" in parsed) {
      mandos = [parsed as Mando];
    } else {
      return { ok: false, errores: ["Formato de texto no reconocido"] };
    }

    if (!Array.isArray(mandos) || mandos.length === 0) {
      return { ok: false, errores: ["No hay mandos en el texto"] };
    }

    const resultado: Mando[] = [];
    for (const m of mandos) {
      const validacion = validarMando(m);
      if (validacion.ok) {
        resultado.push(m);
      }
    }

    if (resultado.length === 0) {
      return { ok: false, errores: ["Ningún mando válido en el texto"] };
    }

    if (resultado.length === 1) {
      return { ok: true, mando: resultado[0] };
    }

    return { ok: false, errores: ["Múltiples mandos en el texto"] };
  } catch (e) {
    return { ok: false, errores: [(e as Error).mensaje || "Error desconocido"] };
  }
}