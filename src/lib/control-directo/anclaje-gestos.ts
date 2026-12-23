/**
 * Anclaje visual con gestos: el punto "…" de la sesión, con topes de tiempo y pulsaciones.
 * (FF-GRA-22, FF-PRV-16, FF-CAP-17..21, FF-CFG-21). La orden se resuelve primero en la tabla,
 * luego con visión local, malla cifrada o externa (consentimiento). Topes: 20 s y 2 pulsaciones.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): carril del
 * puntero (`point "instrucción"`), con verificación de pantalla tras pulsar.
 *
 * El anclaje señala con el compañero y pasa por la compuerta con el texto del elemento encontrado.
 * Tras pulsar, se compara la pantalla: si nada cambió, como mucho un segundo intento.
 * La entrada de la persona lo interrumpe en el acto. En modo guía solo señala.
 */

import type { AccionControl } from "./compuerta";
import type { ElementoTabla, Orden } from "./gramatica-tipos";
import type { Punto } from "./gramatica-tipos";

export interface ResultadoAnclajeGestos {
  punto: Punto;
  textoElemento: string;
  fuente: "tabla" | "vision-local" | "vision-malla" | "externo";
  confianza: number;
  interruptido: boolean;
}

export interface AnclajeGestos {
  resolver(instruccion: string): Promise<ResultadoAnclajeGestos | null>;
}

export type AccionAnclaje = {
  tipo: "point_action";
  instruccion: string;
  textoElemento?: string;
  punto?: Punto;
};

export function accionDeAnclaje(a: AccionAnclaje): AccionControl {
  const texto = a.textoElemento ?? "";
  const objetivo = a.punto ? `${a.punto.x},${a.punto.y}` : "";
  const textoCompleto = a.punto && texto ? `${texto} (${objetivo})` : texto || objetivo || "";
  return {
    tipo: "point",
    texto: a.instruccion,
    objetivo,
    ...(a.punto ? { orden: { tipo: "orden", verbo: "point", args: { text: a.instruccion }, raw: `point "${a.instruccion}"`, indice: 0, fuente: null } as unknown as Orden } : {}),
  };
}

export function esAnclajeVisual(o: Orden): boolean {
  return o.verbo === "point" || o.verbo === "el_point";
}

export function extraerTextoInstruccion(o: Orden): string {
  if (o.verbo === "point" && typeof o.args.text === "string") return o.args.text;
  if (o.verbo === "el_point" && typeof (o.args as { label?: string }).label === "string") return (o.args as { label: string }).label;
  return "";
}

export function extraerPunto(o: Orden): Punto | null {
  if (o.verbo === "point_at") {
    return { x: (o.args as { x: number; y: number }).x, y: (o.args as { x: number; y: number }).y };
  }
  return null;
}

export function construirTextoElemento(el: ElementoTabla | null): string {
  if (!el) return "";
  const rol = typeof el.role === "string" ? (el.role.startsWith("AX") ? el.role.slice(2) : el.role).toLowerCase() : "elemento";
  const titulo = typeof el.title === "string" ? el.title : "";
  const label = typeof el.label === "string" ? el.label : "";
  const nombre = titulo || label || (typeof el.id === "string" ? el.id : "");
  return nombre ? `${rol} "${nombre}"` : rol;
}