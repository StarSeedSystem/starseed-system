/**
 * modelo — Operaciones puras sobre Edificios (EDI1205A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type {
  Edificio,
  Piso,
  Vinculo,
  PermisoPiso,
  AsignacionPiso,
  CarpetaDinamica,
  ArchivoDinamico,
  PiezaEjecutable,
  OrigenDestino,
  TipoVinculo,
  FuncionPiso,
  VistaPiso,
  CapaTransmision,
  NivelPermiso,
  AmbitoEdificio,
} from "./tipos";

export type { Edificio, Piso, Vinculo, TipoVinculo, PermisoPiso, AsignacionPiso, CarpetaDinamica, ArchivoDinamico, PiezaEjecutable, OrigenDestino };

/**
 * Hash determinista de 53 bits (Cyrb53).
 */
export function cyrb53(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed,
    h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

function nuevoIdEdificio(ahora: number, nombre?: string): string {
  const hash = nombre ? cyrb53(nombre + ahora).toString(16) : Math.random().toString(36).slice(2, 10);
  return `edf-${hash}`;
}

function nuevoIdPiso(ahora: number, nombre?: string): string {
  const hash = nombre ? cyrb53(nombre + ahora).toString(16) : Math.random().toString(36).slice(2, 10);
  return `piso-${hash}`;
}

function nuevoIdVinculo(ahora: number, origenId?: string, destinoId?: string): string {
  const hash = origenId && destinoId ? cyrb53(origenId + destinoId + ahora).toString(16) : Math.random().toString(36).slice(2, 10);
  return `vinc-${hash}`;
}

const PERMISOS_POR_DEFECTO: PermisoPiso = {
  ver: "privado",
  editar: "privado",
  ejecutar: "privado",
};

const ASIGNACION_POR_DEFECTO: AsignacionPiso = {
  nodosIds: [],
  neuronasIds: [],
  capaTransmision: "organos",
};

export interface EntradaCrearEdificio {
  nombre: string;
  descripcion?: string;
  dueno: string;
  ambito: AmbitoEdificio;
}

export function crearEdificio(entrada: EntradaCrearEdificio, ahora: number = Date.now()): Edificio {
  const nombre = entrada.nombre.replace(/\s+/g, " ").trim().slice(0, 80) || "Edificio sin nombre";
  return {
    id: nuevoIdEdificio(ahora, nombre),
    nombre,
    descripcion: (entrada.descripcion ?? "").trim().slice(0, 300),
    dueno: entrada.dueno,
    ambito: entrada.ambito,
    pisos: [],
    vinculos: [],
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
}

export function renombrarEdificio(edificio: Edificio, nuevoNombre: string, ahora: number = Date.now()): Edificio {
  const nombre = nuevoNombre.replace(/\s+/g, " ").trim().slice(0, 80) || edificio.nombre;
  return {
    ...edificio,
    nombre,
    actualizadoEn: ahora,
  };
}

export interface EntradaCrearPiso {
  nombre: string;
  funcion?: FuncionPiso;
  descripcion?: string;
  vista?: VistaPiso;
  permisos?: Partial<PermisoPiso>;
  asignacion?: Partial<AsignacionPiso>;
  creadoEn?: number;
  actualizadoEn?: number;
}

export function agregarPiso(edificio: Edificio, entrada: EntradaCrearPiso, ahora: number = Date.now()): Edificio {
  const piso: Piso = {
    id: nuevoIdPiso(ahora, entrada.nombre),
    edificioId: edificio.id,
    nombre: entrada.nombre.replace(/\s+/g, " ").trim().slice(0, 60) || "Piso sin nombre",
    funcion: entrada.funcion ?? "libre",
    descripcion: (entrada.descripcion ?? "").trim().slice(0, 200),
    carpetas: [],
    archivos: [],
    piezas: [],
    permisos: { ...PERMISOS_POR_DEFECTO, ...entrada.permisos },
    asignacion: { ...ASIGNACION_POR_DEFECTO, ...entrada.asignacion },
    vista: entrada.vista ?? "3d",
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
  return {
    ...edificio,
    pisos: [...edificio.pisos, piso],
    actualizadoEn: ahora,
  };
}

export function quitarPiso(edificio: Edificio, pisoId: string): Edificio {
  const pisosFiltrados = edificio.pisos.filter((p) => p.id !== pisoId);
  const vinculosFiltrados = edificio.vinculos.filter(
    (v) => v.origen.id !== pisoId && v.destino.id !== pisoId
  );
  return {
    ...edificio,
    pisos: pisosFiltrados,
    vinculos: vinculosFiltrados,
    actualizadoEn: Date.now(),
  };
}

export function renombrarPiso(edificio: Edificio, pisoId: string, nuevoNombre: string, ahora: number = Date.now()): Edificio {
  const nombre = nuevoNombre.replace(/\s+/g, " ").trim().slice(0, 60);
  return {
    ...edificio,
    pisos: edificio.pisos.map((p) =>
      p.id === pisoId ? { ...p, nombre: nombre || p.nombre, actualizadoEn: ahora } : p
    ),
    actualizadoEn: ahora,
  };
}

export interface ParchePiso {
  nombre?: string;
  funcion?: FuncionPiso;
  descripcion?: string;
  vista?: VistaPiso;
  permisos?: Partial<PermisoPiso>;
  asignacion?: Partial<AsignacionPiso>;
  /** Lo que cambia el tablero 2D del piso (`PisoTablero.onActualizarPiso`): `actualizarPiso` ya lo extiende. */
  carpetas?: CarpetaDinamica[];
  archivos?: ArchivoDinamico[];
  piezas?: PiezaEjecutable[];
}

export function actualizarPiso(edificio: Edificio, pisoId: string, parche: ParchePiso, ahora: number = Date.now()): Edificio {
  return {
    ...edificio,
    pisos: edificio.pisos.map((p) => {
      if (p.id !== pisoId) return p;
      const nuevoNombre = parche.nombre?.replace(/\s+/g, " ").trim().slice(0, 60);
      const nuevosPermisos = parche.permisos ? { ...p.permisos, ...parche.permisos } : p.permisos;
      const nuevaAsignacion = parche.asignacion ? { ...p.asignacion, ...parche.asignacion } : p.asignacion;
      return {
        ...p,
        ...parche,
        nombre: nuevoNombre ?? p.nombre,
        permisos: nuevosPermisos,
        asignacion: nuevaAsignacion,
        actualizadoEn: ahora,
      };
    }),
    actualizadoEn: ahora,
  };
}

export interface EntradaCrearVinculo {
  tipo: TipoVinculo;
  origen: OrigenDestino;
  destino: OrigenDestino;
}

export function agregarVinculo(edificio: Edificio, entrada: EntradaCrearVinculo, ahora: number = Date.now()): Edificio {
  const vinculo: Vinculo = {
    id: nuevoIdVinculo(ahora, entrada.origen.id, entrada.destino.id),
    tipo: entrada.tipo,
    origen: entrada.origen,
    destino: entrada.destino,
    creadoEn: ahora,
  };
  return {
    ...edificio,
    vinculos: [...edificio.vinculos, vinculo],
    actualizadoEn: ahora,
  };
}

export function quitarVinculo(edificio: Edificio, vinculoId: string): Edificio {
  return {
    ...edificio,
    vinculos: edificio.vinculos.filter((v) => v.id !== vinculoId),
    actualizadoEn: Date.now(),
  };
}

export function validarEdificio(edificio: Edificio): string[] {
  const errores: string[] = [];
  const pisosIds = new Set(edificio.pisos.map((p) => p.id));
  const vinculosIds = new Set(edificio.vinculos.map((v) => v.id));

  // IDs únicos en pisos
  if (pisosIds.size !== edificio.pisos.length) {
    errores.push("Pisos con id duplicado");
  }

  // IDs únicos en vínculos
  if (vinculosIds.size !== edificio.vinculos.length) {
    errores.push("Vínculos con id duplicado");
  }

  // Vínculos sin extremos huérfanos (solo para tipos internos: piso, carpeta, archivo)
  for (const v of edificio.vinculos) {
    if (v.origen.tipo === "piso" && !pisosIds.has(v.origen.id)) {
      errores.push(`Vínculo ${v.id}: origen piso huérfano (${v.origen.id})`);
    }
    if (v.destino.tipo === "piso" && !pisosIds.has(v.destino.id)) {
      errores.push(`Vínculo ${v.id}: destino piso huérfano (${v.destino.id})`);
    }
    // Nota: no validamos cerebros, carpetas, archivos, edificios externos aquí
  }

  // Ciclos permitidos: no validamos

  return errores;
}

export function vecinosDePiso(edificio: Edificio, pisoId: string): Piso[] {
  const pisosMap = new Map(edificio.pisos.map((p) => [p.id, p]));
  const vecinosIds = new Set<string>();

  for (const v of edificio.vinculos) {
    if (v.origen.tipo === "piso" && v.origen.id === pisoId && v.destino.tipo === "piso") {
      vecinosIds.add(v.destino.id);
    }
    if (v.destino.tipo === "piso" && v.destino.id === pisoId && v.origen.tipo === "piso") {
      vecinosIds.add(v.origen.id);
    }
  }

  return Array.from(vecinosIds).map((id) => pisosMap.get(id)!).filter(Boolean);
}

export function pisosPorFuncion(edificio: Edificio, funcion: FuncionPiso): Piso[] {
  return edificio.pisos.filter((p) => p.funcion === funcion);
}

export function pisosDeNodo(edificio: Edificio, nodoId: string): Piso[] {
  return edificio.pisos.filter((p) => p.asignacion.nodosIds.includes(nodoId));
}
