/**
 * Veredicto de una prueba de control desde la línea `prueba-fin` del aparato
 * CONTROLADO, nunca del conductor. Módulo puro: sin red, sin disco.
 */

export type LineaRegistro = {
  /** Identificador del aparato que emitió la línea. */
  aparato: string;
  /** Texto crudo de la línea de registro. */
  texto: string;
};

export type EstadoVeredicto = "bien" | "mal" | "sin-veredicto";

export type VeredictoPruebaFin = {
  estado: EstadoVeredicto;
  /** Motivo legible en español con acentos. */
  motivo: string;
};

const PREFIJO_PRUEBA_FIN = "prueba-fin ";

type LineaPruebaFin = {
  id: string;
  desenlace: "ok" | "fallo";
  detalle: string;
};

type LineaInterpretada =
  | { kind: "valida"; data: LineaPruebaFin }
  | { kind: "mal-formada" };

function interpretarLineaPruebaFin(texto: string): LineaInterpretada | null {
  if (!texto.startsWith(PREFIJO_PRUEBA_FIN)) return null;
  const resto = texto.slice(PREFIJO_PRUEBA_FIN.length).trim();
  const trozos = resto.split(/\s+/).filter((t) => t.length > 0);
  if (trozos.length === 0) return null;
  const id = trozos[0];
  const desenlace = trozos[1];
  if (!desenlace || (desenlace !== "ok" && desenlace !== "fallo")) {
    return { kind: "mal-formada" };
  }
  return {
    kind: "valida",
    data: { id, desenlace, detalle: trozos.slice(2).join(" ") },
  };
}

function buscarUltimaLinea(
  lineas: LineaRegistro[],
  aparatoControlado: string,
  idPrueba: string,
): LineaInterpretada | null {
  let ultima: LineaInterpretada | null = null;
  for (const linea of lineas) {
    if (linea.aparato !== aparatoControlado) continue;
    const interpretada = interpretarLineaPruebaFin(linea.texto);
    if (!interpretada) continue;
    if (interpretada.kind === "valida" && interpretada.data.id !== idPrueba) continue;
    ultima = interpretada;
  }
  return ultima;
}

function motivoDe(desenlace: "ok" | "fallo", detalle: string): string {
  if (!detalle) return desenlace === "ok" ? "Correcto" : "Fallo";
  return detalle;
}

export function veredictoPruebaFin(
  lineas: LineaRegistro[],
  aparatoControlado: string,
  idPrueba: string,
): VeredictoPruebaFin {
  const ultima = buscarUltimaLinea(lineas, aparatoControlado, idPrueba);
  if (!ultima) {
    return { estado: "sin-veredicto", motivo: "No se encontró línea de prueba-fin válida" };
  }
  if (ultima.kind === "mal-formada") {
    return {
      estado: "sin-veredicto",
      motivo: "Línea mal formada: se esperaba 'ok' o 'fallo'",
    };
  }
  const { desenlace, detalle } = ultima.data;
  const estado: EstadoVeredicto = desenlace === "ok" ? "bien" : "mal";
  return { estado, motivo: motivoDe(desenlace, detalle) };
}
