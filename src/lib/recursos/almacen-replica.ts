import type { ManifiestoAlmacen, TipoAlmacen } from "../almacenes/modelo";

export interface Copia {
  almacenId: string;
  almacenTipo: TipoAlmacen;
  rutaEnAlmacen: string;
  verificada: boolean;
}

export interface EstadoReplica {
  esPrincipal: boolean;
  estaFijada: boolean;
  tieneCopiaVerificadaEnMedioDistinto: boolean;
  medioPrincipal: "disk" | "remote" | "other";
  copiasVerificadas: Copia[];
}

export interface ResultadoBorrado {
  puedeBorrar: boolean;
  motivo?: string;
}

export interface ManifiestoConCopias extends ManifiestoAlmacen {
  copias?: Copia[];
  fijada?: boolean;
  rutaOrigen?: string;
}

export function clasificarPrincipal(
  manifiesto: ManifiestoConCopias,
  almacenesPorId: Map<string, { tipo: TipoAlmacen; nombre: string }>
): { esPrincipal: boolean; razon: string } {
  if (!manifiesto.rutaOrigen) {
    return { esPrincipal: false, razon: "Sin ruta de origen definida" };
  }
  const tipoOrigen = manifiesto.rutaOrigen.startsWith("/Users/") ? "disk" : "remote";
  return { esPrincipal: tipoOrigen === "disk", razon: "Definido por ruta de origen" };
}

export function estadoReplica(
  manifiesto: ManifiestoConCopias,
  almacenesPorId: Map<string, { tipo: TipoAlmacen; nombre: string }>
): EstadoReplica {
  const copias = manifiesto.copias ?? [];
  const copiasVerificadas = copias.filter((c) => c.verificada);
  const esPrincipal = manifiesto.rutaOrigen?.startsWith("/Users/") ?? false;
  const estaFijada = manifiesto.fijada ?? false;

  const almacenesVerificados = new Set(copiasVerificadas.map((c) => c.almacenId));
  const tieneCopiaVerificadaEnMedioDistinto = almacenesVerificados.size >= 2;

  const medioPrincipal = esPrincipal || copiasVerificadas.length > 0
    ? (copiasVerificadas[0]?.almacenTipo === "extraible" ? "other" : "disk")
    : "remote";

  return {
    esPrincipal,
    estaFijada,
    tieneCopiaVerificadaEnMedioDistinto,
    medioPrincipal,
    copiasVerificadas,
  };
}

export function puedeBorrar(
  manifiesto: ManifiestoConCopias,
  almacenesPorId: Map<string, { tipo: TipoAlmacen; nombre: string }>
): ResultadoBorrado {
  const estado = estadoReplica(manifiesto, almacenesPorId);

  if (estado.esPrincipal) {
    return {
      puedeBorrar: false,
      motivo: "No se puede borrar el manifiesto principal (ruta de origen local)",
    };
  }

  if (estado.estaFijada) {
    return {
      puedeBorrar: false,
      motivo: "El manifiesto está fijado y no se puede borrar",
    };
  }

  if (manifiesto.copias === undefined || manifiesto.copias.length === 0) {
    return {
      puedeBorrar: false,
      motivo: "No hay otra copia verificada en un medio distinto",
    };
  }

  const copiasVerificadas = manifiesto.copias.filter((c) => c.verificada);
  if (copiasVerificadas.length === 0) {
    return {
      puedeBorrar: false,
      motivo: "No hay otra copia verificada en un medio distinto",
    };
  }

  const almacenesDistintos = new Set(copiasVerificadas.map((c) => c.almacenId));
  if (almacenesDistintos.size < 2) {
    return {
      puedeBorrar: false,
      motivo: "Las copias verificadas están en el mismo medio",
    };
  }

  return { puedeBorrar: true };
}