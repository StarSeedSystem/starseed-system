/**
 * Modelo de operaciones para Edificios (EDI1205A).
 * Lógica pura: sin Supabase, sin `window`, sin `node:*`.
 * Gestiona pisos, vínculos y validaciones del grafo.
 */

import { type Edificio, type Piso, type Vinculo, type TipoVinculo } from "./tipos";

/**
 * Crea un nuevo edificio con el nombre y dueño dados, vacío de pisos y vínculos.
 */
export function crearEdificio(
  id: string,
  nombre: string,
  dueño: string,
  ambito: "genesis" | "metagenesis" | "libre" = "metagenesis"
): Edificio {
  return {
    id,
    nombre,
    dueño,
    ambito,
    pisos: [],
    vínculos: [],
    creado: new Date().toISOString(),
    actualizado: new Date().toISOString(),
    meta: { version: 1 },
  };
}

/**
 * Renombra un piso dentro de un edificio.
 * Lanza error si el nuevo nombre ya existe o el piso no existe.
 */
export function renombrarPiso(
  edificio: Edificio,
  idPisoActual: string,
  nuevoNombre: string
): Edificio {
  const piso = edificio.pisos.find((p) => p.id === idPisoActual);
  if (!piso) {
    throw new Error(`Piso con id ${idPisoActual} no encontrado`);
  }
  if (edificio.pisos.some((p) => p.id !== idPisoActual && p.nombre === nuevoNombre)) {
    throw new Error(`Ya existe un piso llamado "${nuevoNombre}"`);
  }

  const nuevoEdificio = { ...edificio };
  const indice = nuevoEdificio.pisos.findIndex((p) => p.id === idPisoActual);
  nuevoEdificio.pisos[indice].nombre = nuevoNombre;
  nuevoEdificio.actualizado = new Date().toISOString();
  return nuevoEdificio;
}

/**
 * Añade un piso a un edificio.
 * Lanza error si ya existe un piso con el mismo id o nombre.
 */
export function aniadirPiso(
  edificio: Edificio,
  piso: Piso
): Edificio {
  if (edificio.pisos.some((p) => p.id === piso.id)) {
    throw new Error(`Ya existe un piso con id ${piso.id}`);
  }
  if (edificio.pisos.some((p) => p.nombre === piso.nombre)) {
    throw new Error(`Ya existe un piso llamado "${piso.nombre}"`);
  }

  const nuevoEdificio = { ...edificio };
  nuevoEdificio.pisos.push(piso);
  nuevoEdificio.actualizado = new Date().toISOString();
  return nuevoEdificio;
}

/**
 * Quita un piso de un edificio.
 * Lanza error si el piso tiene vínculos activos donde es origen o destino sin otro piso que lo reemplace.
 * Valida que no queden extremos de vínculos huérfanos.
 */
export function quitarPiso(
  edificio: Edificio,
  idPiso: string
): { edificio: Edificio; error?: string } {
  const piso = edificio.pisos.find((p) => p.id === idPiso);
  if (!piso) {
    return { edificio, error: `Piso con id ${idPiso} no encontrado` };
  }

  // Verificar si el piso es origen o destino de algún vínculo
  const tieneVinculosActivos = edificio.vínculos.some(
    (v) => v.origenId === idPiso || v.destinoId === idPiso
  );

  if (tieneVinculosActivos) {
    return {
      edificio,
      error: `No se puede quitar el piso ${idPiso}: tiene vínculos activos`,
    };
  }

  const nuevoEdificio = edificio.pisos.filter((p) => p.id !== idPiso);

  // Remover vínculos que referencien este piso
  const nuevosVínculos = edificio.vínculos.filter(
    (v) => v.origenId !== idPiso && v.destinoId !== idPiso
  );

  const resultado = {
    ...edificio,
    pisos: nuevoEdificio,
    vínculos: nuevosVínculos,
    actualizado: new Date().toISOString(),
  };

  return { edificio: resultado, error: undefined };
}

/**
 * Añade un vínculo entre dos elementos.
 * Lanza error si algún extremo es huérfano o si crearía una jerarquía prohibida.
 */
export function aniadirVinculo(
  edificio: Edificio,
  vinculo: Vinculo
): { edificio: Edificio; error?: string } {
  // Validar que extremos no sean huérfanos (ambos deben existir)
  const origenExiste = edificio.pisos.some((p) => p.id === vinculo.origenId) ||
    edificio.vínculos.some((v) => v.origenId === vinculo.origenId);
  const destinoExiste = edificio.pisos.some((p) => p.id === vinculo.destinoId) ||
    edificio.vínculos.some((v) => v.destinoId === vinculo.destinoId);

  if (!origenExiste) {
    return { edificio, error: `Origen ${vinculo.origenId} no existe en el edificio` };
  }
  if (!destinoExiste) {
    return { edificio, error: `Destino ${vinculo.destinoId} no existe en el edificio` };
  }

  // Validar que no haya extremos huérfanos: un vínculo no puede tener un extremo
  // que no sea un piso, cerebro, carpeta o archivo válido
  // (La validación completa se hará en migraciones/integraciones)

  const nuevoEdificio = { ...edificio };
  nuevoEdificio.vínculos.push(vinculo);
  nuevoEdificio.actualizado = new Date().toISOString();

  return { edificio: nuevoEdificio, error: undefined };
}

/**
 * Quita un vínculo de un edificio.
 */
export function quitarVinculo(
  edificio: Edificio,
  idVinculo: string
): Edificio {
  const nuevoEdificio = { ...edificio };
  nuevoEdificio.vínculos = nuevoEdificio.vínculos.filter((v) => v.id !== idVinculo);
  nuevoEdificio.actualizado = new Date().toISOString();
  return nuevoEdificio;
}

/**
 * Consulta graph: vecinos de un piso (pisos conectados por vínculos).
 */
export function vecinosDePiso(
  edificio: Edificio,
  idPiso: string
): { vecinos: Piso[]; vinculos: Vinculo[] } {
  const vinculosRelacionados = edificio.vínculos.filter(
    (v) => v.origenId === idPiso || v.destinoId === idPiso
  );

  const idsVecinos = new Set<string>();
  vinculosRelacionados.forEach((v) => {
    if (v.origenId !== idPiso) idsVecinos.add(v.origenId);
    if (v.destinoId !== idPiso) idsVecinos.add(v.destinoId);
  });

  const vecinos: Piso[] = [];
  const vinculosOrdenados: Vinculo[] = [];

  idsVecinos.forEach((id) => {
    const piso = edificio.pisos.find((p) => p.id === id);
    if (piso) {
      vecinos.push(piso);
    }
    // Buscar el vínculo asociado
    const v = vinculosRelacionados.find(
      (vv) => vv.origenId === idPiso || vv.destinoId === idPiso
    );
    if (v) vinculosOrdenados.push(v);
  });

  return { vecinos, vinculos: vinculosOrdenados };
}

/**
 * Consulta graph: pisos por función.
 */
export function pisosPorFuncion(
  edificio: Edificio,
  funcion: string
): Piso[] {
  return edificio.pisos.filter((p) => p.funcion === funcion);
}

/**
 * Consulta graph: pisos de un nodo (a través de asignación).
 * Nota: esto busca pisos cuya asignación incluye el nodoId dado.
 */
export function pisosDeNodo(
  edificio: Edificio,
  nodoId: string
): Piso[] {
  return edificio.pisos.filter((p) =>
    p.asignacion.some((a) => a.nodoId === nodoId)
  );
}

/**
 * Valida un edificio: ids únicos, vínculos sin extremos huérfanos, sin jerarquía impuesta.
 */
export function validarEdificio(
  edificio: Edificio
): { valido: boolean; errores: string[] } {
  const errores: string[] = [];

  // Verificar ids únicos de pisos
  const idsPisos = edificio.pisos.map((p) => p.id);
  const idsDuplicados = idsPisos.filter(
    (id, index) => idsPisos.indexOf(id) !== index
  );
  if (idsDuplicados.length > 0) {
    errores.push(`Ids de piso duplicados: ${idsDuplicados.join(", ")}`);
  }

  // Verificar ids únicos de vínculos
  const idsVínculos = edificio.vínculos.map((v) => v.id);
  const idsVínculosDuplicados = idsVínculos.filter(
    (id, index) => idsVínculos.indexOf(id) !== index
  );
  if (idsVínculosDuplicados.length > 0) {
    errores.push(`Ids de vínculo duplicados: ${idsVínculosDuplicados.join(", ")}`);
  }

  // Verificar que todos los vínculos tengan extremos en pisos existentes
  edificio.vínculos.forEach((v) => {
    const origenExiste = edificio.pisos.some((p) => p.id === v.origenId);
    const destinoExiste = edificio.pisos.some((p) => p.id === v.destinoId);
    if (!origenExiste) {
      errores.push(`Vínculo ${v.id}: origen ${v.origenId} no existe`);
    }
    if (!destinoExiste) {
      errores.push(`Vínculo ${v.id}: destino ${v.destinoId} no existe`);
    }
  });

  // No hay jerarquía impuesta: cualquier piso puede vincularse con cualquier otro
  // (Esto es válido por diseño, no es un error)

  return {
    valido: errores.length === 0,
    errores,
  };
}

/**
 * Migrar un edificio desde una versión anterior.
 * Actualmente solo versión 1 → versión actual.
 */
export function migrarEdificio(
  edificio: Edificio,
  versionOrigen: number
): Edificio {
  if (versionOrigen >= edificio.meta?.version || versionOrigen >= 1) {
    // Ya está en versión actual o no hay migración necesaria
    return edificio;
  }

  const resultado = { ...edificio };

  // Migración: añadir metadatos por defecto si no existen
  if (!resultado.meta) {
    resultado.meta = { version: 1 };
  }

  // Aquí se podrían añadir migraciones específicas por versión
  // Por ahora, la versión 1 ya tiene la estructura completa

  resultado.meta!.version = Math.max(
    (resultado.meta?.version ?? 0),
    1
  );

  return resultado;
}