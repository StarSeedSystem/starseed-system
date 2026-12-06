/**
 * modelo — Operaciones puras sobre Edificios (2026-12-05).
 * ═══════════════════════════════════════════════════════════════════════════
 * Crear, renombrar, añadir/quitar pisos y vínculos, validar, consultas del grafo.
 * Sin red, sin node:*, probado sin navegador.
 */

import {
  type Edificio,
  type Piso,
  type Vinculo,
  type PiezaEjecutable,
  type CarpetaDinamica,
  type PermisoPiso,
  type FuncionPiso,
  type VistaPiso,
  type TipoVinculo,
  PERMISO_POR_DEFECTO,
  funcionMeta,
  tipoVinculoMeta,
  vistaMeta,
} from "./tipos";

export type ResultadoValidacion =
  | { ok: true }
  | { ok: false; errores: string[] };

function nuevoId(ahora: number, prefijo: string): string {
  try {
    return `${prefijo}-${crypto.randomUUID().slice(0, 8)}`;
  } catch {
    return `${prefijo}-${ahora.toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  }
}

function permisoPorDefectoPiso(): PermisoPiso {
  return { ...PERMISO_POR_DEFECTO };
}

export function crearEdificio(
  duenio: string,
  nombre: string,
  ambito: Edificio["ambito"],
  descripcion: string = "",
  ahora: number = Date.now(),
): Edificio {
  const nombreLimpio = nombre.replace(/\s+/g, " ").trim().slice(0, 80) || "Edificio sin nombre";
  return {
    id: nuevoId(ahora, "edf"),
    duenio,
    nombre: nombreLimpio,
    descripcion: descripcion.trim().slice(0, 500),
    ambito,
    pisos: [],
    vinculos: [],
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
}

export function renombrarEdificio(
  edificio: Edificio,
  nuevoNombre: string,
  ahora: number = Date.now(),
): Edificio {
  const nombreLimpio = nuevoNombre.replace(/\s+/g, " ").trim().slice(0, 80) || edificio.nombre;
  return {
    ...edificio,
    nombre: nombreLimpio,
    actualizadoEn: ahora,
  };
}

export function actualizarDescripcionEdificio(
  edificio: Edificio,
  descripcion: string,
  ahora: number = Date.now(),
): Edificio {
  return {
    ...edificio,
    descripcion: descripcion.trim().slice(0, 500),
    actualizadoEn: ahora,
  };
}

function crearPisoBase(
  edificioId: string,
  nombre: string,
  funcion: FuncionPiso,
  descripcion: string = "",
  ahora: number,
): Piso {
  const meta = funcionMeta(funcion);
  const nombreLimpio = nombre.replace(/\s+/g, " ").trim().slice(0, 60) || meta.etiqueta;
  return {
    id: nuevoId(ahora, "pis"),
    edificioId,
    nombre: nombreLimpio,
    descripcion: descripcion.trim().slice(0, 300) || meta.descripcion,
    funcion,
    carpetas: [],
    piezas: [],
    permiso: permisoPorDefectoPiso(),
    asignacionNodos: [],
    asignacionNeuronas: [],
    capaTransmision: "defecto",
    vista: "3d",
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
}

export function añadirPiso(
  edificio: Edificio,
  nombre: string,
  funcion: FuncionPiso,
  descripcion: string = "",
  ahora: number = Date.now(),
): Edificio {
  const piso = crearPisoBase(edificio.id, nombre, funcion, descripcion, ahora);
  return {
    ...edificio,
    pisos: [...edificio.pisos, piso],
    actualizadoEn: ahora,
  };
}

export function renombrarPiso(
  edificio: Edificio,
  pisoId: string,
  nuevoNombre: string,
  ahora: number = Date.now(),
): Edificio {
  return {
    ...edificio,
    pisos: edificio.pisos.map((p) => {
      if (p.id !== pisoId) return p;
      const nombreLimpio = nuevoNombre.replace(/\s+/g, " ").trim().slice(0, 60) || p.nombre;
      return { ...p, nombre: nombreLimpio, actualizadoEn: ahora };
    }),
    actualizadoEn: ahora,
  };
}

export function actualizarPiso(
  edificio: Edificio,
  pisoId: string,
  parche: Partial<Omit<Piso, "id" | "edificioId" | "creadoEn">>,
  ahora: number = Date.now(),
): Edificio {
  return {
    ...edificio,
    pisos: edificio.pisos.map((p) => {
      if (p.id !== pisoId) return p;
      const actualizado: Piso = { ...p, ...parche, actualizadoEn: ahora };
      if (parche.nombre !== undefined) {
        actualizado.nombre = parche.nombre.replace(/\s+/g, " ").trim().slice(0, 60) || p.nombre;
      }
      if (parche.carpetas !== undefined) {
        actualizado.carpetas = Array.from(new Set(parche.carpetas.map((c) => c.id))).map((id) =>
          parche.carpetas!.find((c) => c.id === id)!
        );
      }
      if (parche.piezas !== undefined) {
        actualizado.piezas = Array.from(new Set(parche.piezas.map((pc) => pc.id))).map((id) =>
          parche.piezas!.find((pc) => pc.id === id)!
        );
      }
      if (parche.asignacionNodos !== undefined) {
        actualizado.asignacionNodos = Array.from(new Set(parche.asignacionNodos));
      }
      if (parche.asignacionNeuronas !== undefined) {
        actualizado.asignacionNeuronas = Array.from(new Set(parche.asignacionNeuronas));
      }
      if (parche.permiso !== undefined) {
        actualizado.permiso = { ...PERMISO_POR_DEFECTO, ...parche.permiso };
      }
      return actualizado;
    }),
    actualizadoEn: ahora,
  };
}

export function quitarPiso(edificio: Edificio, pisoId: string, ahora: number = Date.now()): Edificio {
  return {
    ...edificio,
    pisos: edificio.pisos.filter((p) => p.id !== pisoId),
    vinculos: edificio.vinculos.filter(
      (v) =>
        !(
          (v.origenTipo === "piso" && v.origenId === pisoId) ||
          (v.destinoTipo === "piso" && v.destinoId === pisoId)
        )
    ),
    actualizadoEn: ahora,
  };
}

export function añadirCarpeta(
  edificio: Edificio,
  pisoId: string,
  nombre: string,
  fuente: string,
  formato: string,
  descripcion: string = "",
  ahora: number = Date.now(),
): Edificio {
  const piso = edificio.pisos.find((p) => p.id === pisoId);
  if (!piso) return edificio;
  const carpeta: CarpetaDinamica = {
    id: nuevoId(ahora, "car"),
    nombre: nombre.replace(/\s+/g, " ").trim().slice(0, 60) || "Carpeta",
    fuente: fuente.trim().slice(0, 200),
    formato: formato.trim().slice(0, 50),
    descripcion: descripcion.trim().slice(0, 200),
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
  return actualizarPiso(edificio, pisoId, { carpetas: [...piso.carpetas, carpeta] }, ahora);
}

export function quitarCarpeta(
  edificio: Edificio,
  pisoId: string,
  carpetaId: string,
  ahora: number = Date.now(),
): Edificio {
  const piso = edificio.pisos.find((p) => p.id === pisoId);
  if (!piso) return edificio;
  return actualizarPiso(
    edificio,
    pisoId,
    { carpetas: piso.carpetas.filter((c) => c.id !== carpetaId) },
    ahora
  );
}

export function añadirPieza(
  edificio: Edificio,
  pisoId: string,
  nombre: string,
  tipo: PiezaEjecutable["tipo"],
  descripcion: string = "",
  configuracion: Record<string, unknown> = {},
  ahora: number = Date.now(),
): Edificio {
  const piso = edificio.pisos.find((p) => p.id === pisoId);
  if (!piso) return edificio;
  const permisoPieza: PermisoPiso = {
    ver: piso.permiso.ver,
    editar: piso.permiso.editar,
    ejecutar: "privado",
  };
  const pieza: PiezaEjecutable = {
    id: nuevoId(ahora, "pza"),
    nombre: nombre.replace(/\s+/g, " ").trim().slice(0, 60) || "Pieza",
    tipo,
    descripcion: descripcion.trim().slice(0, 300),
    permiso: permisoPieza,
    configuracion,
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
  return actualizarPiso(edificio, pisoId, { piezas: [...piso.piezas, pieza] }, ahora);
}

function permisoEjecutarMasRestrictivo(pisoPermiso: PermisoPiso, piezaPermiso: PermisoPiso): PermisoPiso {
  const orden = { publico: 2, grupos: 1, privado: 0 };
  const maxPermitido = pisoPermiso.ejecutar;
  const solicitado = piezaPermiso.ejecutar;
  const ejecutar = orden[solicitado] <= orden[maxPermitido] ? solicitado : maxPermitido;
  return { ...pisoPermiso, ...piezaPermiso, ejecutar };
}

export function actualizarPieza(
  edificio: Edificio,
  pisoId: string,
  piezaId: string,
  parche: Partial<Omit<PiezaEjecutable, "id" | "creadoEn">>,
  ahora: number = Date.now(),
): Edificio {
  const piso = edificio.pisos.find((p) => p.id === pisoId);
  if (!piso) return edificio;
  const pieza = piso.piezas.find((pc) => pc.id === piezaId);
  if (!pieza) return edificio;
  const permisoBase = parche.permiso ? { ...piso.permiso, ...parche.permiso } : pieza.permiso;
  const permisoActualizado = permisoEjecutarMasRestrictivo(piso.permiso, permisoBase);
  return actualizarPiso(
    edificio,
    pisoId,
    {
      piezas: piso.piezas.map((pc) => {
        if (pc.id !== piezaId) return pc;
        return {
          ...pc,
          ...parche,
          permiso: permisoActualizado,
          nombre:
            typeof parche.nombre === "string"
              ? parche.nombre.replace(/\s+/g, " ").trim().slice(0, 60) || pc.nombre
              : pc.nombre,
          actualizadoEn: ahora,
        };
      }),
    },
    ahora
  );
}

export function quitarPieza(
  edificio: Edificio,
  pisoId: string,
  piezaId: string,
  ahora: number = Date.now(),
): Edificio {
  const piso = edificio.pisos.find((p) => p.id === pisoId);
  if (!piso) return edificio;
  return actualizarPiso(
    edificio,
    pisoId,
    { piezas: piso.piezas.filter((pc) => pc.id !== piezaId) },
    ahora
  );
}

export function añadirVinculo(
  edificio: Edificio,
  tipo: TipoVinculo,
  origenTipo: Vinculo["origenTipo"],
  origenId: string,
  destinoTipo: Vinculo["destinoTipo"],
  destinoId: string,
  descripcion: string = "",
  ahora: number = Date.now(),
): Edificio {
  const vinculo: Vinculo = {
    id: nuevoId(ahora, "vnk"),
    tipo,
    origenTipo,
    origenId,
    destinoTipo,
    destinoId,
    descripcion: descripcion.trim().slice(0, 300),
    creadoEn: ahora,
  };
  return {
    ...edificio,
    vinculos: [...edificio.vinculos, vinculo],
    actualizadoEn: ahora,
  };
}

export function quitarVinculo(edificio: Edificio, vinculoId: string, ahora: number = Date.now()): Edificio {
  return {
    ...edificio,
    vinculos: edificio.vinculos.filter((v) => v.id !== vinculoId),
    actualizadoEn: ahora,
  };
}

export function validarEdificio(edificio: Edificio): ResultadoValidacion {
  const errores: string[] = [];
  const pisosIds = new Set(edificio.pisos.map((p) => p.id));
  const vinculosIds = new Set(edificio.vinculos.map((v) => v.id));

  if (pisosIds.size !== edificio.pisos.length) {
    errores.push("IDs de pisos duplicados");
  }
  if (vinculosIds.size !== edificio.vinculos.length) {
    errores.push("IDs de vínculos duplicados");
  }

  for (const v of edificio.vinculos) {
    let origenExiste = false;
    let destinoExiste = false;

    switch (v.origenTipo) {
      case "piso":
        origenExiste = pisosIds.has(v.origenId);
        break;
      case "cerebro":
      case "carpeta":
      case "archivo":
      case "edificio":
        origenExiste = true;
        break;
    }

    switch (v.destinoTipo) {
      case "piso":
        destinoExiste = pisosIds.has(v.destinoId);
        break;
      case "cerebro":
      case "carpeta":
      case "archivo":
      case "edificio":
        destinoExiste = true;
        break;
    }

    if (!origenExiste) {
      errores.push(`Vínculo ${v.id}: origen ${v.origenTipo}:${v.origenId} no existe`);
    }
    if (!destinoExiste) {
      errores.push(`Vínculo ${v.id}: destino ${v.destinoTipo}:${v.destinoId} no existe`);
    }
  }

  for (const piso of edificio.pisos) {
    if (piso.edificioId !== edificio.id) {
      errores.push(`Piso ${piso.id}: edificioId no coincide`);
    }
    const piezas = (piso as Piso).piezas ?? [];
    for (const pieza of piezas) {
      if (pieza.permiso.ejecutar !== "privado" && piso.permiso.ejecutar === "privado") {
        errores.push(`Pieza ${pieza.id} en piso ${piso.id}: permiso ejecutar más amplio que el piso`);
      }
    }
  }

  return errores.length === 0 ? { ok: true } : { ok: false, errores };
}

export function vecinosDePiso(edificio: Edificio, pisoId: string): Piso[] {
  const vinculosRelacionados = edificio.vinculos.filter(
    (v) =>
      (v.origenTipo === "piso" && v.origenId === pisoId) ||
      (v.destinoTipo === "piso" && v.destinoId === pisoId)
  );
  const pisosVecinosIds = new Set<string>();
  for (const v of vinculosRelacionados) {
    if (v.origenTipo === "piso" && v.origenId !== pisoId) pisosVecinosIds.add(v.origenId);
    if (v.destinoTipo === "piso" && v.destinoId !== pisoId) pisosVecinosIds.add(v.destinoId);
  }
  return edificio.pisos.filter((p) => pisosVecinosIds.has(p.id));
}

export function pisosPorFuncion(edificio: Edificio, funcion: FuncionPiso): Piso[] {
  return edificio.pisos.filter((p) => p.funcion === funcion);
}

export function pisosDeNodo(edificio: Edificio, nodoId: string): Piso[] {
  return edificio.pisos.filter((p) => p.asignacionNodos.includes(nodoId));
}

export function pisosDeNeurona(edificio: Edificio, neuronaId: string): Piso[] {
  return edificio.pisos.filter((p) => p.asignacionNeuronas.includes(neuronaId));
}

export function vinculosDePiso(edificio: Edificio, pisoId: string): Vinculo[] {
  return edificio.vinculos.filter(
    (v) =>
      (v.origenTipo === "piso" && v.origenId === pisoId) ||
      (v.destinoTipo === "piso" && v.destinoId === pisoId)
  );
}

export function vinculosEntrePisos(edificio: Edificio, pisoIdA: string, pisoIdB: string): Vinculo[] {
  return edificio.vinculos.filter(
    (v) =>
      (v.origenTipo === "piso" && v.destinoTipo === "piso" && v.origenId === pisoIdA && v.destinoId === pisoIdB) ||
      (v.origenTipo === "piso" && v.destinoTipo === "piso" && v.origenId === pisoIdB && v.destinoId === pisoIdA)
  );
}

export function obtenerPiso(edificio: Edificio, pisoId: string): Piso | undefined {
  return edificio.pisos.find((p) => p.id === pisoId);
}

export function obtenerPieza(edificio: Edificio, pisoId: string, piezaId: string): PiezaEjecutable | undefined {
  const piso = edificio.pisos.find((p) => p.id === pisoId);
  return piso?.piezas.find((pc) => pc.id === piezaId);
}

export function obtenerCarpeta(edificio: Edificio, pisoId: string, carpetaId: string): CarpetaDinamica | undefined {
  const piso = edificio.pisos.find((p) => p.id === pisoId);
  return piso?.carpetas.find((c) => c.id === carpetaId);
}