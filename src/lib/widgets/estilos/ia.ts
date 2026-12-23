/**
 * Estilos de widget con Astraura (EST1222B).
 *
 * La IA no escribe CSS ni código: rellena la misma ficha de datos que usan los estilos de fábrica y
 * `normalizarEstilo` descarta lo que no esté en el vocabulario y corrige los colores que no se leen.
 * UNA llamada por petición, tope por hora en este aparato, y solo modelos gratis o locales.
 * `variarEstilo` hace variaciones por reglas, sin IA y sin red: es lo que se ofrece si no hay ninguna.
 */
import { estadoTope, registrarMarca, type EstadoTope } from "@/lib/dock/iconos/ia-prompt";
import { CLAVE_COMPOSICION, COMPOSICIONES, DISENOS_POR_TIPO } from "./catalogo";
import {
  BORDES, FORMAS_ESTILO, LETRAS, MOVIMIENTOS, normalizarEstilo, PREFIJO_PROPIO, SOMBRAS, TEXTURAS, type EstiloWidget,
} from "./modelo";

export const MAX_DESCRIPCION_ESTILO = 500;
export const TOPE_ESTILOS_POR_HORA = 10;
export const CANTIDAD_IA = 3;
const CLAVE_MARCAS = "starseed.widgets.estilos.ia.v1";

export interface MensajeIA { role: "system" | "user"; content: string }
export interface EncargoEstilo { descripcion: string; tipo?: string; nombreTipo?: string; base?: EstiloWidget | null; cantidad?: number }

export function construirEncargoEstilo(e: EncargoEstilo): MensajeIA[] {
  const n = Math.max(1, Math.min(CANTIDAD_IA, e.cantidad ?? CANTIDAD_IA));
  const disenos = [...Object.entries(DISENOS_POR_TIPO), [CLAVE_COMPOSICION, COMPOSICIONES] as const].map(([t, l]) => `${t}: ${l.map((d) => d.id).join(" | ")}`).join("; ");
  const system = [
    "Eres la diseñadora de widgets de StarSeed OS. Describes estilos visuales como DATOS JSON; nunca escribes CSS, HTML ni código.",
    `Responde SOLO con un array JSON de ${n} estilos distintos entre sí. Cada uno lleva exactamente estos campos:`,
    '"nombre" (2-3 palabras), "caracter" (una frase: qué se siente), "etiquetas" (3 palabras),',
    '"tono": "oscuro" | "claro",',
    '"fondo": de 1 a 3 colores "#rrggbb" (oscuros si el tono es oscuro, pálidos si es claro), "opacidad": 0.6 a 1, "desenfoque": 0 a 40,',
    '"luz": 0 a 1, "brillo": 0 a 1, "acento": "#rrggbb", "acento2": "#rrggbb",',
    `"borde": ${BORDES.join(" | ")}; "grosor": 1 a 4; "forma": ${FORMAS_ESTILO.join(" | ")};`,
    `"sombra": ${SOMBRAS.join(" | ")}; "textura": ${TEXTURAS.join(" | ")}; "fuerzaTextura": 0 a 1;`,
    `"letra": ${LETRAS.join(" | ")}; "movimiento": ${MOVIMIENTOS.join(" | ")};`,
    '"tinte": {"saturacion": 0 a 1.8, "matiz": -180 a 180, "sepia": 0 a 1} (1, 0, 0 deja los colores como son);',
    `"disenos": objeto opcional con el diseño interior por tipo de widget. ${CLAVE_COMPOSICION} es la composición de los demás widgets. Valores: ${disenos}.`,
    "Los textos, en español. El contenido debe leerse siempre bien.",
  ].join("\n");
  const user = [
    `Quiero este estilo: ${e.descripcion.replace(/\s+/g, " ").trim().slice(0, MAX_DESCRIPCION_ESTILO) || "sorpréndeme con algo original y agradable"}.`,
    e.nombreTipo ? `Es sobre todo para el widget «${e.nombreTipo}» (${e.tipo}).` : "",
    e.base ? `Parte de este y varíalo:\n${JSON.stringify({ ...e.base, id: undefined })}` : "",
  ].filter(Boolean).join("\n");
  return [{ role: "system", content: system }, { role: "user", content: user }];
}

/** Los objetos JSON completos que haya en un texto, aunque la respuesta venga cortada o con prosa alrededor. */
function objetosEn(texto: string): unknown[] {
  const salida: unknown[] = [];
  for (let i = texto.indexOf("{"); i >= 0; i = texto.indexOf("{", i + 1)) {
    let nivel = 0, cadena = false;
    for (let j = i; j < texto.length; j++) {
      const c = texto[j];
      if (cadena) { if (c === "\\") j++; else if (c === '"') cadena = false; continue; }
      if (c === '"') cadena = true;
      else if (c === "{") nivel++;
      else if (c === "}" && --nivel === 0) {
        try { salida.push(JSON.parse(texto.slice(i, j + 1))); i = j; } catch { /* no era un objeto suelto: se prueba el siguiente */ }
        break;
      }
    }
  }
  return salida;
}

/** Lee la respuesta: solo salen estilos válidos y con id propio provisional. */
export function leerRespuestaEstilos(respuesta: unknown, cantidad = CANTIDAD_IA): EstiloWidget[] {
  if (typeof respuesta !== "string") return [];
  return objetosEn(respuesta.slice(0, 40_000))
    .flatMap((o) => (Array.isArray((o as { estilos?: unknown }).estilos) ? (o as { estilos: unknown[] }).estilos : [o]))
    .map((o, i) => normalizarEstilo({ ...(o as object), familia: "propios" }, `${PREFIJO_PROPIO}ia-${i}`))
    .filter((e): e is EstiloWidget => e !== null)
    .slice(0, cantidad);
}

function girar(hex: string, grados: number): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  let h = d ? (max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0;
  h = (h + grados + 720) % 360;
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round((l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

/** Tres variaciones por reglas de un estilo (color girado, otra forma y textura, más intenso). Sin IA. */
export function variarEstilo(base: EstiloWidget, semilla = 0): EstiloWidget[] {
  const otro = <T,>(lista: readonly T[], actual: T, paso: number): T => lista[(lista.indexOf(actual) + 1 + ((paso + semilla) % (lista.length - 1))) % lista.length];
  const giro = (g: number) => ({ fondo: base.fondo.map((c) => girar(c, g)), ...(base.acento ? { acento: girar(base.acento, g) } : {}), ...(base.acento2 ? { acento2: girar(base.acento2, g) } : {}) });
  const g = 40 + ((semilla * 37) % 80);
  const recetas: Partial<EstiloWidget>[] = [
    { ...giro(g), nombre: `${base.nombre} en otro color` },
    { ...giro(-g), textura: otro(TEXTURAS, base.textura, 2), forma: otro(FORMAS_ESTILO, base.forma, 1), nombre: `${base.nombre} con otra forma` },
    { luz: Math.min(1, base.luz + 0.35), sombra: "halo", borde: "neon", movimiento: "respirar", tinte: { ...base.tinte, saturacion: Math.min(1.8, base.tinte.saturacion + 0.35) }, nombre: `${base.nombre} encendido` },
  ];
  return recetas.map((r, i) => normalizarEstilo({ ...base, ...r, nombre: r.nombre!.slice(0, 40), familia: "propios" }, `${PREFIJO_PROPIO}var-${semilla}-${i}`)!);
}

function leerMarcas(): number[] {
  try {
    const a = JSON.parse(localStorage.getItem(CLAVE_MARCAS) ?? "[]");
    return Array.isArray(a) ? a.filter((x): x is number => typeof x === "number" && Number.isFinite(x)) : [];
  } catch { return []; }
}
export const topeEstilos = (ahora = Date.now()): EstadoTope => estadoTope(typeof window === "undefined" ? [] : leerMarcas(), ahora, TOPE_ESTILOS_POR_HORA);

export const SIN_IA_ESTILOS =
  "Ahora mismo no hay ninguna IA lista. Conecta una gratuita en Ajustes › Inteligencia o instala un modelo local desde la Biblioteca. Mientras tanto puedes usar «Variar sin IA».";

export type RespuestaEstilos = { ok: true; estilos: EstiloWidget[]; via?: string } | { ok: false; motivo: string };

export async function pedirEstilos(e: EncargoEstilo, o: { signal?: AbortSignal; onEstado?: (t: string) => void } = {}): Promise<RespuestaEstilos> {
  if (typeof window === "undefined") return { ok: false, motivo: "Los estilos con IA se piden desde el navegador." };
  const tope = topeEstilos();
  if (!tope.permitido) return { ok: false, motivo: `Has pedido ${tope.usadas} de ${tope.tope} esta hora. Podrás pedir más en unos ${tope.reintentarEnMin} min.` };
  const [{ detectAvailability }, { astrauraChat }, { elegirModeloGratis }] = await Promise.all([
    import("@/ai/astraura/availability"), import("@/ai/astraura/router"), import("@/lib/dock/iconos/ia-variaciones"),
  ]);
  const modelo = elegirModeloGratis(await detectAvailability(true).catch(() => []));
  if (!modelo) return { ok: false, motivo: SIN_IA_ESTILOS };
  try { localStorage.setItem(CLAVE_MARCAS, JSON.stringify(registrarMarca(leerMarcas(), Date.now()))); } catch { /* sin almacén, el tope dura esta sesión */ }
  o.onEstado?.("Astraura está diseñando…");
  try {
    const r = await astrauraChat({
      messages: construirEncargoEstilo(e), taskHint: "creative", temperature: 0.9, maxTokens: 2400,
      signal: o.signal, onStatus: o.onEstado, forceSource: { sourceId: modelo.sourceId, modelId: modelo.modelId },
    });
    if (r.route?.local) return { ok: false, motivo: "Ninguna IA respondió ahora mismo. Prueba en un rato o usa «Variar sin IA»." };
    const estilos = leerRespuestaEstilos(r.text, e.cantidad ?? CANTIDAD_IA);
    if (!estilos.length) return { ok: false, motivo: "La respuesta no trae ningún estilo utilizable. Prueba a describirlo de otra forma." };
    return { ok: true, estilos, ...(r.route ? { via: `${r.route.sourceLabel} · ${r.route.modelLabel}` } : {}) };
  } catch (err) {
    return { ok: false, motivo: (err as { name?: string })?.name === "AbortError" ? "Cancelado." : `No se pudo pedir el estilo: ${err instanceof Error ? err.message : "error desconocido"}.` };
  }
}
