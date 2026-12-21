/**
 * Tabla de tiempos de Freefall (FF-TAR-08..11, FF-WS-35).
 * 
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 *
 * @description
 * Calcula la tabla de tiempos y el resumen de los seis relojes (observación, transporte, inferencia, envío, respuesta, retorno).
 * Incluye cálculo de mediana y p95.
 */

import { relojes, type MarcasLinea, type RelojesAccion } from "./sesion-turnos";

export interface FilaTabla {
  linea: string;
  relojes: RelojesAccion;
  pasa: boolean;
  motivo?: string;
}

/** Calcula los relojes para una serie de líneas con sus marcas. */
export function tablaTiempos(lineas: { texto: string; marcas: MarcasLinea }[]): FilaTabla[] {
  return lineas.map(({ texto, marcas }) => {
    const r = relojes(marcas);
    const pasa = verificarPasa(r);
    return { linea: texto, relojes: r, pasa: pasa.pasa, motivo: pasa.motivo };
  });
}

function verificarPasa(r: RelojesAccion): { pasa: boolean; motivo?: string } {
  // Objetivos del contrato: reflejo < 5 ms, decisor local < 100 ms, primera línea del planificador < 1 s.
  if (r.inferencia !== null && r.inferencia >= 1000) {
    return { pasa: false, motivo: "Primera línea del planificador ≥ 1 s" };
  }
  return { pasa: true };
}

export interface ResumenTiempos {
  mediana: RelojesAccion;
  p95: RelojesAccion;
}

/** Calcula mediana y p95 para cada reloj. */
export function resumenTiempos(lineas: { marcas: MarcasLinea }[]): ResumenTiempos {
  const todasLasMarcas = lineas.map((l) => relojes(l.marcas));
  return {
    mediana: calcularEstadistica(todasLasMarcas, "mediana"),
    p95: calcularEstadistica(todasLasMarcas, "p95"),
  };
}

function calcularEstadistica(datos: RelojesAccion[], tipo: "mediana" | "p95"): RelojesAccion {
  const claves: (keyof RelojesAccion)[] = ["observacion", "transporte", "inferencia", "envio", "respuesta", "retorno"];
  const res: any = {};
  for (const k of claves) {
    const valores = datos.map((d) => d[k]).filter((v): v is number => v !== null);
    if (valores.length === 0) {
      res[k] = null;
    } else {
      valores.sort((a, b) => a - b);
      if (tipo === "mediana") {
        const mid = Math.floor(valores.length / 2);
        res[k] = valores.length % 2 === 0 ? (valores[mid - 1] + valores[mid]) / 2 : valores[mid];
      } else {
        const index = Math.floor(valores.length * 0.95);
        res[k] = valores[index];
      }
    }
  }
  return res;
}
