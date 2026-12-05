/** Política de actualización por sistema y capa (contrato §4): automática en todas las neuronas,
 * automática solo en una, programada por ventana o manual. Puro: sin React, sin red, sin `node:*`. */
import { CAPAS_ORDEN, type CapaActualizacion } from "./manifiesto";

export type ModoPolitica = "automatica-todas" | "automatica-esta" | "programada" | "manual";

export interface PoliticaCapa {
  modo: ModoPolitica;
  ventana?: { desdeH: number; hastaH: number };
}

export type PoliticaSistema = Record<CapaActualizacion, PoliticaCapa>;

/** Tipos de entidad que reciben versiones (contrato §4). */
export type TipoEntidad = "perfil-privado" | "pagina-publica" | "grupo-jerarquico" | "grupo-democratico";

/** Política por defecto por tipo de entidad (contrato §4). */
export function politicaPorDefecto(tipo: TipoEntidad): PoliticaSistema {
  const base: PoliticaSistema = {
    datos: { modo: "automatica-todas" },
    interfaz: { modo: "automatica-todas" },
    sw: { modo: "automatica-esta" },
    servicios: { modo: "manual" },
    modelos: { modo: "manual" },
    nativa: { modo: "manual" },
  };
  if (tipo === "perfil-privado") return base;
  if (tipo === "pagina-publica") {
    return {
      ...base,
      sw: { modo: "automatica-todas" },
    };
  }
  if (tipo === "grupo-jerarquico") return base;
  if (tipo === "os") return { ...base, sw: { modo: "automatica-todas" }, modelos: { modo: "programada", ventana: VENTANA_NOCTURNA } };
  // grupo-democratico: mismos modes que perfil-privado
  return base;
}

/** Contexto para decidir si una capa debe aplicarse. */
export interface ContextoDecision {
  ahoraH: number;
  esNeuronaElegida: boolean;
  aprobada: boolean;
  requiereAprobacion: boolean;
}

/** Tipo de decisión por capa. */
export const VENTANA_NOCTURNA: { desdeH: number; hastaH: number } = { desdeH: 3, hastaH: 6 };

export type Decision = "aplicar" | "avisar" | "esperar";

/** Decisión de una capa en ESTA neurona.
 *  - Sin aprobación cuando se requiere → siempre 'esperar'
 *  - manual → 'avisar'
 *  - automatica-esta → 'aplicar' solo si esNeuronaElegida, si no 'avisar'
 *  - programada → 'aplicar' dentro de la ventana [desdeH,hastaH) con cruce de medianoche si desdeH>hastaH, fuera 'esperar'
 *  - automatica-todas → 'aplicar' */
export function decidirPolitica(p: PoliticaCapa, ctx: ContextoDecision): Decision {
  if (ctx.requiereAprobacion && !ctx.aprobada) return "esperar";
  switch (p.modo) {
    case "automatica-todas": return "aplicar";
    case "automatica-esta": return ctx.esNeuronaElegida ? "aplicar" : "avisar";
    case "programada": {
      if (!p.ventana) return "esperar";
      const { desdeH, hastaH } = p.ventana;
      if (desdeH === hastaH) return "aplicar"; // ventana de 24 h
      if (desdeH < hastaH) return ctx.ahoraH >= desdeH && ctx.ahoraH < hastaH ? "aplicar" : "esperar";
      // cruce de medianoche: desdeH > hastaH
      return ctx.ahoraH >= desdeH || ctx.ahoraH < hastaH ? "aplicar" : "esperar";
    }
    default: return "avisar";
  }
}

/** Sanea una política que llega del almacenamiento: lo que falte o venga mal queda en manual. */
export function sanearPolitica(x: unknown): PoliticaSistema {
  const src = x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {};
  const out = {} as PoliticaSistema;
  for (const capa of CAPAS_ORDEN) {
    const c = src[capa] as Record<string, unknown> | undefined;
    if (!c || typeof c !== "object") {
      out[capa] = { modo: "manual" };
      continue;
    }
    const modo = c.modo as string | undefined;
    if (
      typeof modo !== "string" ||
      !["automatica-todas", "automatica-esta", "programada", "manual"].includes(modo)
    ) {
      out[capa] = { modo: "manual" };
      continue;
    }
    if (modo === "programada") {
      const ventana = c.ventana as Record<string, unknown> | undefined;
      if (
        !ventana ||
        typeof ventana !== "object" ||
        Array.isArray(ventana) ||
        typeof ventana.desdeH !== "number" ||
        typeof ventana.hastaH !== "number" ||
        ventana.desdeH < 0 ||
        ventana.desdeH > 23 ||
        ventana.hastaH < 0 ||
        ventana.hastaH > 23
      ) {
        out[capa] = { modo: "programada", ventana: { desdeH: 3, hastaH: 6 } };
        continue;
      }
      out[capa] = { modo: "programada", ventana: { desdeH: ventana.desdeH, hastaH: ventana.hastaH } };
    } else {
      out[capa] = { modo };
    }
  }
  return out;
}