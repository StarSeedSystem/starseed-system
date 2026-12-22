/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 */

import { redactarTexto } from "../mando/memorias";

export interface DatosInforme {
  version?: string;
  plataforma?: string;
  capas?: Array<{ nombre: string; url?: string; latenciaMs?: number }>;
  permisos?: Array<{ tipo: string; concedido: boolean }>;
  ajustes?: { modo?: string; politicaPorCapa?: Record<string, boolean>; soloLocal?: boolean };
  peticiones?: Array<{ metodo: string; url: string }>;
  claves?: Array<string>;
  textoTeclado?: string;
}

export function informeDiagnostico(datos: DatosInforme): string {
  const { version, plataforma, capas, permisos, ajustes, peticiones, claves, textoTeclado } = datos;

  const lineas: string[] = [];

  if (version) {
    lineas.push(`Versión: ${version}`);
  }
  if (plataforma) {
    lineas.push(`Plataforma: ${plataforma}`);
  }

  if (capas && capas.length > 0) {
    lineas.push("Capas:");
    for (const capa of capas) {
      const latencia = capa.latenciaMs !== undefined ? ` (latencia: ${capa.latenciaMs} ms)` : "";
      lineas.push(`  - ${capa.nombre}${latencia}`);
    }
  }

  if (permisos && permisos.length > 0) {
    lineas.push("Permisos:");
    for (const permiso of permisos) {
      lineas.push(`  - ${permiso.tipo}: ${permiso.concedido ? "concedido" : "denegado"}`);
    }
  }

  if (ajustes) {
    const { modo, politicaPorCapa, soloLocal } = ajustes;
    if (modo) {
      lineas.push(`Modo: ${modo}`);
    }
    if (politicaPorCapa && Object.keys(politicaPorCapa).length > 0) {
      lineas.push("Políticas por capa:");
      for (const [clave, valor] of Object.entries(politicaPorCapa)) {
        lineas.push(`  - ${clave}: ${valor}`);
      }
    }
    if (soloLocal !== undefined) {
      lineas.push(`Solo local: ${soloLocal}`);
    }
  }

  const resultado = lineas.join("\n");

  return redactarTexto(resultado);
}