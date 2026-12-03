export type ModeloEstado = "activo" | "deprecado" | "experimental";

export type ModeloTipo = "llm" | "embedding" | "vision" | "audio" | "multimodal";

export interface ModeloMetadato {
  id: string;
  nombre: string;
  tipo: ModeloTipo;
  ramMinGB: number;
  ramMaxGB: number;
  version: string;
  estado: ModeloEstado;
}

export interface EstadisticasCatalogo {
  total: number;
  activos: number;
  deprecados: number;
  porTipo: Record<string, number>;
  ramMinima: number;
  ramMaxima: number;
}

export type OperacionMetadatos =
  | "listar"
  | "filtrarPorRam"
  | "verificarCompatibilidad"
  | "obtenerEstadisticas";

export function filtrarPorRam(
  catalogo: readonly ModeloMetadato[],
  ramDisponibleGB: number
): ModeloMetadato[] {
  if (!catalogo.length || ramDisponibleGB === null || ramDisponibleGB === undefined) {
    return [];
  }
  const ram = Number(ramDisponibleGB);
  if (Number.isNaN(ram) || ram <= 0) {
    return [];
  }
  return catalogo.filter((modelo) => modelo.ramMinGB <= ram);
}

export function verificarCompatibilidad(
  modelo: ModeloMetadato | null | undefined,
  ramDisponible: number
): boolean {
  if (!modelo || ramDisponible === null || ramDisponible === undefined) {
    return false;
  }
  const ram = Number(ramDisponible);
  if (Number.isNaN(ram)) {
    return false;
  }
  return modelo.ramMaxGB <= ram;
}

function obtenerEstadisticas(catalogo: readonly ModeloMetadato[]): EstadisticasCatalogo {
  if (!catalogo.length) {
    return {
      total: 0,
      activos: 0,
      deprecados: 0,
      porTipo: {} as Record<string, number>,
      ramMinima: 0,
      ramMaxima: 0,
    };
  }

  const porTipo: Record<string, number> = {};

  let ramMinima = Number.POSITIVE_INFINITY;
  let ramMaxima = Number.NEGATIVE_INFINITY;

  for (const modelo of catalogo) {
    porTipo[modelo.tipo] = (porTipo[modelo.tipo] ?? 0) + 1;
    if (modelo.ramMinGB < ramMinima) ramMinima = modelo.ramMinGB;
    if (modelo.ramMaxGB > ramMaxima) ramMaxima = modelo.ramMaxGB;
  }

  const activos = catalogo.filter((m) => m.estado === "activo").length;
  const deprecados = catalogo.filter((m) => m.estado === "deprecado").length;

  return {
    total: catalogo.length,
    activos,
    deprecados,
    porTipo,
    ramMinima: ramMinima === Number.POSITIVE_INFINITY ? 0 : ramMinima,
    ramMaxima: ramMaxima === Number.NEGATIVE_INFINITY ? 0 : ramMaxima,
  };
}

export function gestionarMetadatos(
  catalogo: readonly ModeloMetadato[],
  operacion: OperacionMetadatos,
  ...args: unknown[]
): ModeloMetadato[] | boolean | EstadisticasCatalogo {
  switch (operacion) {
    case "listar": {
      return [...catalogo];
    }
    case "filtrarPorRam": {
      const ramDisponibleGB = args[0] as number;
      return filtrarPorRam(catalogo, ramDisponibleGB);
    }
    case "verificarCompatibilidad": {
      const ramDisponibleGB = args[0] as number;
      const modeloId = args[1] as string;
      if (!modeloId) {
        return false;
      }
      const modelo = catalogo.find((m) => m.id === modeloId);
      return verificarCompatibilidad(modelo ?? null, ramDisponibleGB);
    }
    case "obtenerEstadisticas": {
      return obtenerEstadisticas(catalogo);
    }
    default: {
      throw new Error(`Operación no soportada: ${operacion}`);
    }
  }
}