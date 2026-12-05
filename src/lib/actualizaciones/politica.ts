<<<<<<< HEAD
/** Política de actualización por sistema y capa (contrato §4): automática en todas las neuronas,
 * automática solo en una, programada por ventana o manual. Puro: sin React, sin red, sin `node:*`. */
=======
>>>>>>> 8580eac49 (salvavidas · S1010-ACT2b: trabajo del agente antes de las puertas (tsc / vitest))
import { CAPAS_ORDEN, type CapaActualizacion } from "./manifiesto";
export { type CapaActualizacion } from "./manifiesto";
export type ModoPolitica = "automatica-todas" | "automatica-esta" | "programada" | "manual";
<<<<<<< HEAD

export const MODOS_POLITICA: readonly ModoPolitica[] = ["automatica-todas", "automatica-esta", "programada", "manual"];

export const NOMBRE_MODO: Record<ModoPolitica, string> = {
  "automatica-todas": "Automática en todas mis neuronas", "automatica-esta": "Automática solo en esta neurona",
  programada: "Programada", manual: "Manual (avisarme)",
};

export const NOMBRE_MODO_CORTO: Record<ModoPolitica, string> = {
  "automatica-todas": "Auto · todas", "automatica-esta": "Auto · esta", programada: "Programada", manual: "Manual",
};

/** Horas locales: inicio y fin exclusivo; si fin < inicio, la ventana cruza la medianoche. */
export interface VentanaHoraria { desdeH: number; hastaH: number }

export interface PoliticaCapa {
  modo: ModoPolitica;
  ventana?: VentanaHoraria;
  /** Si la capa exige aprobación explícita antes de aplicarse (grupos democráticos). */
  requiereAprobacion?: boolean;
}

export type PoliticaSistema = Record<CapaActualizacion, PoliticaCapa>;

/** Tipos de sistema/entidad que reciben versiones (los del diálogo «Crear en la red» y el perfil). */
export type TipoEntidad = "perfil" | "pagina" | "grupo" | "comunidad" | "estudio" | "evento" | "os";

/** Nombres del contrato §4 (se aceptan junto con los del producto: `perfil` ≡ `perfil-privado`). */
export type TipoEntidadContrato = "perfil-privado" | "pagina-publica" | "grupo-jerarquico" | "grupo-democratico";

export type TipoSistema = TipoEntidad | TipoEntidadContrato;

export const NOMBRE_TIPO: Record<TipoEntidad, string> = {
  perfil: "perfil privado", pagina: "página pública", grupo: "grupo", comunidad: "comunidad",
  estudio: "grupo de estudio", evento: "evento", os: "StarSeed OS",
};

export const VENTANA_NOCTURNA: VentanaHoraria = { desdeH: 3, hastaH: 6 };
const P = (modo: ModoPolitica, ventana?: VentanaHoraria): PoliticaCapa => (ventana ? { modo, ventana: { ...ventana } } : { modo });

/** ¿Este tipo de sistema exige aprobación antes de aplicar una versión? */
export function sistemaRequiereAprobacion(tipo: TipoSistema): boolean {
  return tipo === "grupo-democratico";
}

/** Política por defecto (contrato §4): perfil y grupo jerárquico → datos e interfaz automáticas,
 * sw solo en la neurona elegida, el resto avisa; página pública → además el sw va solo;
 * grupo democrático → los mismos modos marcados «requiere aprobación»; OS → modelos nocturnos. */
export function politicaPorDefecto(tipo: TipoSistema): PoliticaSistema {
  const base: PoliticaSistema = {
    datos: P("automatica-todas"), interfaz: P("automatica-todas"), sw: P("automatica-esta"),
    servicios: P("manual"), modelos: P("manual"), nativa: P("manual"),
  };
  if (tipo === "os") return { ...base, modelos: P("programada", VENTANA_NOCTURNA) };
  if (tipo === "pagina" || tipo === "pagina-publica") return { ...base, sw: P("automatica-todas") };
  if (sistemaRequiereAprobacion(tipo)) {
    const out = {} as PoliticaSistema;
    for (const capa of CAPAS_ORDEN) out[capa] = { ...base[capa], requiereAprobacion: true };
    return out;
  }
  return base;
}

/** Hora local, neurona elegida y aprobación (opcionales para no romper llamadores existentes). */
export interface ContextoDecision {
  ahoraH: number; esNeuronaElegida: boolean; aprobada?: boolean; requiereAprobacion?: boolean;
}

=======
export interface PoliticaCapa { modo: ModoPolitica; ventana?: { desdeH: number; hastaH: number }; }
export type PoliticaSistema = Record<CapaActualizacion, PoliticaCapa>;
export type TipoEntidad = "perfil-privado" | "perfil" | "os" | "pagina-publica" | "pagina" | "grupo-jerarquico" | "grupo" | "grupo-democratico" | "comunidad" | "estudio" | "evento";
>>>>>>> 8580eac49 (salvavidas · S1010-ACT2b: trabajo del agente antes de las puertas (tsc / vitest))
export type Decision = "aplicar" | "avisar" | "esperar";
export interface ContextoDecision { ahoraH: number; esNeuronaElegida: boolean; aprobada?: boolean; requiereAprobacion?: boolean; }
export const MODOS_POLITICA: ModoPolitica[] = ["automatica-todas", "automatica-esta", "programada", "manual"];
export const NOMBRE_MODO: Record<ModoPolitica, string> = { "automatica-todas": "Automática (todas)", "automatica-esta": "Automática (esta neurona)", "programada": "Programada", "manual": "Manual (avisarme)" };
export const VENTANA_NOCTURNA = { desdeH: 3, hastaH: 6 };
export const NOMBRE_TIPO: Record<TipoEntidad, string> = { "perfil-privado":"Perfil privado","perfil":"Perfil","os":"Genesis","pagina-publica":"Página pública","pagina":"Página","grupo-jerarquico":"Grupo jerárquico","grupo":"Grupo","grupo-democratico":"Grupo democrático","comunidad":"Comunidad","estudio":"Estudio","evento":"Evento" };
export function politicaPorDefecto(tipo: TipoEntidad): PoliticaSistema {
  const perfilBase: PoliticaSistema = { datos:{modo:"automatica-todas"}, interfaz:{modo:"automatica-todas"}, sw:{modo:"automatica-esta"}, servicios:{modo:"manual"}, modelos:{modo:"manual"}, nativa:{modo:"manual"} };
  const paginaBase: PoliticaSistema = { datos:{modo:"automatica-todas"}, interfaz:{modo:"automatica-todas"}, sw:{modo:"automatica-todas"}, servicios:{modo:"manual"}, modelos:{modo:"manual"}, nativa:{modo:"manual"} };
  const osBase: PoliticaSistema = { datos:{modo:"automatica-todas"}, interfaz:{modo:"automatica-todas"}, sw:{modo:"automatica-todas"}, servicios:{modo:"manual"}, modelos:{modo:"programada", ventana: {desdeH:VENTANA_NOCTURNA.desdeH, hastaH:VENTANA_NOCTURNA.hastaH}}, nativa:{modo:"manual"} };
  if (tipo === "os") return osBase;
  if (["perfil","perfil-privado","grupo-jerarquico","grupo","grupo-democratico"].includes(tipo)) return perfilBase;
  return ["pagina","pagina-publica","comunidad","estudio","evento"].includes(tipo) ? paginaBase : perfilBase;
}
<<<<<<< HEAD

/** Decisión de una capa en ESTA neurona: sin la aprobación exigida se espera, sea cual sea el modo. */
export function decidirPolitica(p: PoliticaCapa, ctx: ContextoDecision): Decision {
  const requiere = ctx.requiereAprobacion ?? p.requiereAprobacion ?? false;
  if (requiere && ctx.aprobada !== true) return "esperar";
  switch (p.modo) {
    case "automatica-todas": return "aplicar";
    case "automatica-esta": return ctx.esNeuronaElegida ? "aplicar" : "avisar";
    case "programada": return dentroDeVentana(ctx.ahoraH, p.ventana ?? VENTANA_NOCTURNA) ? "aplicar" : "esperar";
    default: return "avisar";
  }
}

const hora = (x: unknown): number | null => (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 23 ? (x as number) : null);

/** Sanea una política que llega del almacenamiento: lo que falte o venga mal queda en manual. */
export function sanearPolitica(x: unknown): PoliticaSistema {
  const src = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
  const out = {} as PoliticaSistema;
  for (const capa of CAPAS_ORDEN) {
    const c = src[capa] as Record<string, unknown> | undefined;
    const modo = c && MODOS_POLITICA.includes(c.modo as ModoPolitica) ? (c.modo as ModoPolitica) : "manual";
    const v = c?.ventana as Record<string, unknown> | undefined;
    const d = hora(v?.desdeH), h = hora(v?.hastaH);
    const limpia = modo === "programada"
      ? P("programada", d !== null && h !== null ? { desdeH: d, hastaH: h } : VENTANA_NOCTURNA)
      : P(modo);
    out[capa] = c?.requiereAprobacion === true ? { ...limpia, requiereAprobacion: true } : limpia;
  }
  return out;
}

/** Texto corto de una política para una ficha («3 capas automáticas · 3 con aviso»). */
export function resumenPolitica(p: PoliticaSistema): string {
  const auto = CAPAS_ORDEN.filter((c) => p[c].modo.startsWith("automatica"));
  const prog = CAPAS_ORDEN.filter((c) => p[c].modo === "programada");
  const man = CAPAS_ORDEN.length - auto.length - prog.length, partes: string[] = [];
  if (auto.length) partes.push(`${auto.length} ${auto.length === 1 ? "capa automática" : "capas automáticas"}`);
  if (prog.length) partes.push(`${prog.length} programada${prog.length === 1 ? "" : "s"}`);
  if (man) partes.push(`${man} con aviso`);
  return partes.join(" · ");
=======
export function resumenPolitica(p: PoliticaSistema): string {
  let auto=0, prog=0, avis=0; for (const capa of CAPAS_ORDEN) { const c=p[capa]; if (c.modo==="programada") prog++; else if (c.modo.startsWith("automatica")) auto++; else avis++; }
  const partes:string[]=[]; if (auto>0) partes.push(`${auto} ${auto===1?"capa automática":"capas automáticas"}`); if (prog>0) partes.push(`${prog} ${prog===1?"programada":"programadas"}`); if (avis>0) partes.push(`${avis} con aviso`); return partes.join(" · ")||"sin política";
}
export function decidirPolitica(p: PoliticaCapa, ctx: ContextoDecision): Decision {
  if (ctx.requiereAprobacion && !ctx.aprobada) return "esperar";
  switch (p.modo) {
    case "automatica-todas": return "aplicar";
    case "automatica-esta": return ctx.esNeuronaElegida ? "aplicar" : "avisar";
    case "programada": if (!p.ventana) return "esperar"; const {desdeH,hastaH}=p.ventana; if (desdeH===hastaH) return "aplicar"; if (desdeH<hastaH) return ctx.ahoraH>=desdeH && ctx.ahoraH<hastaH ? "aplicar":"esperar"; return ctx.ahoraH>=desdeH || ctx.ahoraH<hastaH ? "aplicar":"esperar";
    default: return "avisar";
  }
}
export function sanearPolitica(x: unknown): PoliticaSistema {
  const src = x && typeof x==="object" && !Array.isArray(x) ? x as Record<string,unknown> : {};
  const out = {} as PoliticaSistema; for (const capa of CAPAS_ORDEN) {
    const c = src[capa] as Record<string,unknown>|undefined; if (!c || typeof c!=="object" || Array.isArray(c)) { out[capa]={modo:"manual"}; continue; }
    const modo = c.modo; if (typeof modo!=="string" || !MODOS_POLITICA.includes(modo as ModoPolitica)) { out[capa]={modo:"manual"}; continue; }
    if (modo==="programada") {
      const ventana = c.ventana as Record<string,unknown>|undefined; if (!ventana || typeof ventana!=="object" || Array.isArray(ventana) || typeof ventana.desdeH!=="number" || typeof ventana.hastaH!=="number" || ventana.desdeH<0 || ventana.desdeH>23 || ventana.hastaH<0 || ventana.hastaH>23) { out[capa]={modo:"programada", ventana:VENTANA_NOCTURNA}; continue; }
      out[capa]={modo:"programada", ventana:{desdeH:ventana.desdeH, hastaH:ventana.hastaH}};
    } else { out[capa]={modo:modo as ModoPolitica}; }
  } return out;
>>>>>>> 8580eac49 (salvavidas · S1010-ACT2b: trabajo del agente antes de las puertas (tsc / vitest))
}
