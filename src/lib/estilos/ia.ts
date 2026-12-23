/**
 * Pide estilos a Astraura (EST1222B). Una sola llamada por petición, solo con modelos locales o gratuitos y con el
 * mismo tope por hora que los iconos con IA, contado aparte. Si no hay IA lista, lo dice.
 */

import { TOPE_IA_POR_HORA, estadoTope, registrarMarca } from "@/lib/dock/iconos/ia-prompt";
import { SIN_IA_MOTIVO, elegirModeloGratis } from "@/lib/dock/iconos/ia-variaciones";
import { encargoEstilo, leerPropuestas, type AreaIA, type PropuestaIA } from "./ia-prompt";
import { idPropio } from "./menus/propios";

const CLAVE_MARCAS = "starseed.estilos.ia.v1";

function marcas(): number[] {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(CLAVE_MARCAS) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
  } catch { return []; }
}

export type ResultadoIA = { propuestas: PropuestaIA[]; via?: string } | { motivo: string };

export async function pedirEstilos(area: AreaIA, peticion: string, signal?: AbortSignal): Promise<ResultadoIA> {
  const tope = estadoTope(marcas(), Date.now(), TOPE_IA_POR_HORA);
  if (!tope.permitido) return { motivo: `Ya pediste ${tope.usadas} veces esta hora. Podrás volver a pedir en unos ${tope.reintentarEnMin} min.` };
  try {
    const [{ detectAvailability }, { astrauraChat }] = await Promise.all([import("@/ai/astraura/availability"), import("@/ai/astraura/router")]);
    const modelo = elegirModeloGratis(await detectAvailability(true).catch(() => []));
    if (!modelo) return { motivo: SIN_IA_MOTIVO };
    // Cuenta aunque falle: el tope protege el gasto, no solo los aciertos.
    try { window.localStorage.setItem(CLAVE_MARCAS, JSON.stringify(registrarMarca(marcas(), Date.now()))); } catch { /* sin almacén */ }
    const r = await astrauraChat({
      messages: encargoEstilo(area, peticion), taskHint: "creative", temperature: 0.9, maxTokens: 3000, signal,
      forceSource: { sourceId: modelo.sourceId, modelId: modelo.modelId },
    });
    if (r.route?.local) return { motivo: "Ninguna IA respondió ahora mismo. Prueba de nuevo en un rato." };
    const propuestas = leerPropuestas(area, r.text, idPropio);
    if (!propuestas.length) return { motivo: "La respuesta no traía ningún estilo que se pueda usar. Prueba con otra descripción." };
    return { propuestas, via: r.route ? `${r.route.sourceLabel} · ${r.route.modelLabel}` : undefined };
  } catch (e) {
    return { motivo: (e as { name?: string })?.name === "AbortError" ? "Cancelado." : "No se pudo pedir a Astraura. Revisa la conexión y prueba de nuevo." };
  }
}
