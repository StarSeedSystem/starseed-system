import { OpcionCatalogo } from "./catalogo-opciones";

/**
 * REVISIÓN DE CATÁLOGO DE CONECTORES (Ola actual)
 * 
 * Módulo PURO: no hace I/O, solo procesa los datos de entrada.
 * 
 * @param opciones - Array de OpcionCatalogo a revisar.
 * @param fechas - Registro que mapea el id de cada opción a la fecha AAAA-MM-DD
 *               de la última comprobación REAL (proporcionada por archivos o personas).
 * @param hoy - Fecha actual en formato AAAA-MM-DD.
 * @param maxDias - Máximo de días para considerar una opción al día (por defecto 90).
 * @returns Array de resultados de revisión en el mismo orden que las opciones.
 */
export function marcarRevision(
  opciones: OpcionCatalogo[],
  fechas: Record<string, string>,
  hoy: string,
  maxDias = 90
): { id: string; verificado: string | null; estado: "al-dia" | "a-revisar" | "sin-verificar"; diasDesde: number | null; texto: string }[] {

  const hoyMs = Date.UTC(
    parseInt(hoy.substring(0, 4)),
    parseInt(hoy.substring(5, 7)) - 1,
    parseInt(hoy.substring(8, 10))
  );

  return opciones.map((opcion) => {
    const id = opcion.id;
    const fechaStr = fechas[id];

    if (!fechaStr || !/^\d{4}-\d{2}-\d{2}$/.test(fechaStr)) {
      return {
        id,
        verificado: null,
        estado: "sin-verificar",
        diasDesde: null,
        texto: "Sin verificar todavía."
      };
    }

    const fechaMs = Date.UTC(
      parseInt(fechaStr.substring(0, 4)),
      parseInt(fechaStr.substring(5, 7)) - 1,
      parseInt(fechaStr.substring(8, 10))
    );

    if (fechaMs > hoyMs) {
      return {
        id,
        verificado: null,
        estado: "sin-verificar",
        diasDesde: null,
        texto: "Fecha no válida."
      };
    }

    const diffMs = Math.abs(fechaMs - hoyMs);
    const dias = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (dias <= maxDias) {
      const verbo = dias === 1 ? "1 día" : `${dias} días`;
      return {
        id,
        verificado: fechaStr,
        estado: "al-dia",
        diasDesde: dias,
        texto: `Verificado ${verbo}.`
      };
    } else {
      const verbo = dias === 1 ? "1 día" : `${dias} días`;
      return {
        id,
        verificado: fechaStr,
        estado: "a-revisar",
        diasDesde: dias,
        texto: `${verbo} de la última comprobación; conviene revisarla.`
      };
    }
  });
}

/**
 * Cuenta la cantidad de registros por estado.
 */
export function contarEstados(
  filas: { estado: "al-dia" | "a-revisar" | "sin-verificar" }[]
): { alDia: number; aRevisar: number; sinVerificar: number } {
  const resultado = {
    alDia: 0,
    aRevisar: 0,
    sinVerificar: 0
  };

  for (const fila of filas) {
    switch (fila.estado) {
      case "al-dia":
        resultado.alDia++;
        break;
      case "a-revisar":
        resultado.aRevisar++;
        break;
      case "sin-verificar":
        resultado.sinVerificar++;
        break;
    }
  }

  return resultado;
}