/**
 * Edificios · Lógica pura (E1).
 * ---------------------------------------------------------------------------
 * Operaciones: crear, renombrar, añadir/quitar pisos y vínculos,
 * validación y consultas del grafo.
 * Módulo PURO: sin Supabase, sin window, sin node:* .
 * ---------------------------------------------------------------------------
 */

import type {
  Edificio,
  FuncionPiso,
  Piso,
  Pieza,
  PermisoPieza,
  TipoVinculo,
  VistaPiso,
  Vinculo,
} from "./tipos";

/* ────────────────────────────────────────────────────────────────────────── */
/// Utilidades internas
/* ────────────────────────────────────────────────────────────────────────── */

function generarId(): string {
  return `edificio-${Math.random().toString(36).substr(2, 9)}`;
}

function generarNombreCorto(longitud = 8): string {
  const chars = "abcdefghijklmnopqrstuvwxyz0123456789";
  let resultado = "";
  for (let i = 0; i < longitud; i++) {
    resultado += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return resultado;
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Operaciones de Edificio
/* ────────────────────────────────────────────────────────────────────────── */

export function crearEdificio(
  nombre: string,
  propietario: "genesis" | "poligenesis" | "metagenesis" | "libre"
): Edificio {
  const edificio: Edificio = {
    id: generarId(),
    nombre,
    propietario,
    pisos: [],
    createdAt: Date.now(),
  };
  return edificio;
}

export function renombrarEdificio(
  edificio: Edificio,
  nuevoNombre: string
): Edificio {
  return {
    ...edificio,
    nombre: nuevoNombre,
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Operaciones de Piso
/* ────────────────────────────────────────────────────────────────────────── */

export function crearPiso(
  nombre: string,
  funcion: FuncionPiso,
  vista: VistaPiso = "2d",
  permisos: PermisoPieza = "privado"
): Piso {
  const piso: Piso = {
    id: generarId(),
    nombre,
    funcion,
    vista,
    permisos,
    nodoAsignado: null,
    neuronasAsignadas: [],
    archivoFuente: "",
    formato: "",
  };
  return piso;
}

export function renombrarPiso(
  piso: Piso,
  nuevoNombre: string
): Piso {
  return {
    ...piso,
    nombre: nuevoNombre,
  };
}

export function asignarPisoANodo(
  piso: Piso,
  nodoId: string
): Piso {
  return {
    ...piso,
    nodoAsignado: nodoId,
  };
}

export function asignarNeuronasAPiso(
  piso: Piso,
  neuronas: string[]
): Piso {
  return {
    ...piso,
    neuronasAsignadas: [...new Set([...piso.neuronasAsignadas, ...neuronas])],
  };
}

export function establecerFuentePiso(
  piso: Piso,
  archivoFuente: string,
  formato: string
): Piso {
  return {
    ...piso,
    archivoFuente: archivoFuente,
    formato: formato,
  };
}

export function actualizarPermisoPiso(
  piso: Piso,
  nuevoPermiso: PermisoPieza
): Piso {
  return {
    ...piso,
    permisos: nuevoPermiso,
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Operaciones de Vínculo
/* ────────────────────────────────────────────────────────────────────────── */

export function crearVinculo(
  tipo: TipoVinculo,
  origen: string,
  destino: string
): Vinculo {
  const vinculo: Vinculo = {
    id: generarId(),
    tipo,
    origen,
    destino,
    activo: true,
  };
  return vinculo;
}

export function actualizarVinculo(
  vinculo: Vinculo,
  activo?: boolean
): Vinculo {
  return {
    ...vinculo,
    activo: activo !== undefined ? activo : vinculo.activo,
  };
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Operaciones de Pieza
/* ────────────────────────────────────────────────────────────────────────── */

export function crearPieza(
  nombre: string,
  codigo: string,
  pisoId: string,
  permiso: PermisoPieza = "privado"
): Pieza {
  const pieza: Pieza = {
    id: generarId(),
    nombre,
    codigo,
    pisoId,
    permiso,
  };
  return pieza;
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Validación
/* ────────────────────────────────────────────────────────────────────────── */

export function validarEdificio(edificio: Edificio): string | null {
  if (!edificio.nombre || edificio.nombre.trim().length === 0) {
    return "El nombre del edificio es obligatorio";
  }
  if (edificio.propietario !== "genesis" && edificio.propietario !== "poligenesis" && edificio.propietario !== "metagenesis" && edificio.propietario !== "libre") {
    return "Propietario inválido";
  }
  return null;
}

export function validarPiso(piso: Piso): string | null {
  if (!piso.nombre || piso.nombre.trim().length === 0) {
    return "El nombre del piso es obligatorio";
  }
  if (!piso.funcion) {
    return "La función del piso es obligatoria";
  }
  if (piso.vista !== "2d" && piso.vista !== "3d" && piso.vista !== "4d") {
    return "Vista inválida";
  }
  return null;
}

export function validarVinculo(vinculo: Vinculo): string | null {
  if (!vinculo.tipo) {
    return "El tipo de vínculo es obligatorio";
  }
  const tiposValidos: TipoVinculo[] = ["contiene", "sincroniza", "alimenta", "ejecuta", "refleja"];
  if (!tiposValidos.includes(vinculo.tipo)) {
    return "Tipo de vínculo inválido";
  }
  if (!vinculo.origen) {
    return "El origen del vínculo es obligatorio";
  }
  if (!vinculo.destino) {
    return "El destino del vínculo es obligatorio";
  }
  if (vinculo.origen === vinculo.destino) {
    return "El origen y destino no pueden ser el mismo";
  }
  return null;
}

export function validarPieza(pieza: Pieza): string | null {
  if (!pieza.nombre || pieza.nombre.trim().length === 0) {
    return "El nombre de la pieza es obligatorio";
  }
  if (!pieza.codigo || pieza.codigo.trim().length === 0) {
    return "El código de la pieza es obligatorio";
  }
  return null;
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Consulta de grafos: vecinos de un piso
/* ────────────────────────────────────────────────────────────────────────── */

export function vecinosDePiso(
  pisoId: string,
  vinculos: readonly Vinculo[],
  todosLosPisos: readonly Piso[]
): { entrantes: string[]; salientes: string[] } {
  const entrantes: string[] = [];
  const salientes: string[] = [];

  for (const v of vinculos) {
    if (v.destino === pisoId) {
      entrantes.push(v.origen);
    }
    if (v.origen === pisoId) {
      salientes.push(v.destino);
    }
  }

  return { entrantes, salientes };
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Consulta de grafos: pisos por función
/* ────────────────────────────────────────────────────────────────────────── */

export function pisosPorFuncion(
  funcion: FuncionPiso,
  todosLosPisos: readonly Piso[]
): Piso[] {
  return todosLosPisos.filter((p) => p.funcion === funcion);
}

/* ────────────────────────────────────────────────────────────────────────── */
/// Consulta de grafos: pisos de un nodo
/* ────────────────────────────────────────────────────────────────────────── */

export function pisosDeNodo(
  nodoId: string,
  todosLosPisos: readonly Piso[]
): Piso[] {
  return todosLosPisos.filter((p) => p.nodoAsignado === nodoId);
}