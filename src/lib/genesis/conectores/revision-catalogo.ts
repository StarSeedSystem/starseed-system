import { OpcionCatalogo } from "./catalogo-opciones";

export type EstadoRevision = "al-dia" | "a-revisar" | "sin-verificar";

export interface ResultadoRevision {
  id: string;
  verificado: string | null;
  estado: EstadoRevision;
  diasDesde: number | null;
  texto: string;
}

export function marcarRevision(
  opciones: OpcionCatalogo[],
  fechas: Record<string, string>,
  hoy: string,
  maxDias = 90
): ResultadoRevision[] {
  return opciones.map((op) => {
    const fechaStr = fechas[op.id];
    const resultado: ResultadoRevision = {
      id: op.id,
      verificado: null,
      estado: "sin-verificar",
      diasDesde: null,
      texto: "Sin verificar todavía.",
    };

    if (!fechaStr) {
      return resultado;
    }

    const partes = fechaStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!partes) {
      return resultado;
    }

    const anio = parseInt(partes[1], 10);
    const mes = parseInt(partes[2], 10) - 1;
    const dia = parseInt(partes[3], 10);

    const fechaRev = Date.UTC(anio, mes, dia);
    const fechaHoy = Date.UTC(
      parseInt(hoy.substring(0, 4), 10),
      parseInt(hoy.substring(5, 7), 10) - 1,
      parseInt(hoy.substring(8, 10), 10)
    );

    if (fechaRev > fechaHoy) {
      return resultado;
    }

    const diffMs = fechaHoy - fechaRev;
    const dias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    resultado.verificado = fechaStr;
    resultado.diasDesde = dias;

    if (dias <= maxDias) {
      resultado.estado = "al-dia";
      const diaTexto = dias === 1 ? "1 día" : `${dias} días`;
      resultado.texto = `Verificado hace ${diaTexto}.`;
    } else {
      resultado.estado = "a-revisar";
      const diaTexto = dias === 1 ? "1 día" : `${dias} días`;
      resultado.texto = `Hace ${diaTexto} de la última comprobación; conviene revisarla.`;
    }

    return resultado;
  });
}

export interface ConteoEstados {
  alDia: number;
  aRevisar: number;
  sinVerificar: number;
}

export function contarEstados(filas: ResultadoRevision[]): ConteoEstados {
  return filas.reduce(
    (acc, fila) => {
      if (fila.estado === "al-dia") {
        acc.alDia++;
      } else if (fila.estado === "a-revisar") {
        acc.aRevisar++;
      } else {
        acc.sinVerificar++;
      }
      return acc;
    },
    { alDia: 0, aRevisar: 0, sinVerificar: 0 }
  );
}