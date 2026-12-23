/**
 * Anclaje visual: de una instrucción («el botón Publicar») a un punto (FFS1221-07 · FF-GRA-22, FF-CAP-17..21,
 * FF-CFG-21). Orden: tabla de elementos, visión de esta neurona, visión de otra neurona propia y, al final,
 * un modelo externo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): carril del puntero
 * (`point "instrucción"`), con tope de 20 s y 2 pulsaciones por instrucción.
 *
 * Solo encuentra el punto; nunca pulsa. `punto` va en píxeles del cuadro, como `click X Y`: quien lo use
 * escribe esa línea y la manda por la compuerta y la sesión de siempre. Los motores se inyectan.
 */

import { puedeSalir, type CapturaAnclaje, type DestinoCaptura, type FuenteVision, type TablaAnclaje } from "./anclaje-privacidad";
import { normalizar, quitarMarcas } from "./compuerta-riesgo";
import { CLAVES_NOMBRE } from "./gramatica";
import { REJILLA } from "./gramatica-dibujo";
import type { Punto } from "./gramatica-tipos";
import { Mapeo } from "./mapeo";
import type { AjustesControlDirecto } from "./perfil";
import { redactar } from "./redactar";
import type { InfoElemento } from "./tabla-elementos";

export interface LimitesAnclaje { segundos: number; pulsaciones: number; confianzaMinima: number; /** Motor preferido dentro de su escalón. */ motor: string | null }
export type AjustesAnclaje = AjustesControlDirecto & { anclaje?: Partial<LimitesAnclaje> };

export interface RespuestaMotor extends Punto { confianza: number; /** Por defecto, píxeles de la imagen. */ espacio?: "pixeles" | "norm1000" }
export interface MotorAnclaje extends DestinoCaptura {
  id: string;
  localizar(peticion: { instruccion: string; imagen: string; ancho: number; alto: number }, senal: AbortSignal): Promise<RespuestaMotor | null>;
}
export interface RelojAnclaje { ahora(): number; /** Devuelve cómo anular el aviso. */ programar(ms: number, fn: () => void): () => void }

export const MOTIVO_ANCLAJE = {
  cancelado: "Se canceló la búsqueda.",
  tiempo_agotado: "Se acabó el tiempo para encontrarlo.",
  sin_pulsaciones: "Ya se usaron las pulsaciones de esta instrucción.",
  elemento_apagado: "Ese elemento está desactivado.",
  sin_motor: "La lista de elementos no basta y no hay ningún modelo de visión disponible.",
  sin_captura: "No hay imagen de la pantalla donde buscar.",
  no_encontrado: "No se encontró en la pantalla.",
  fuera_de_pantalla: "El punto encontrado cae fuera de la pantalla.",
  poca_confianza: "No hay seguridad suficiente de que sea ese elemento.",
  destino_no_local: "Ese modelo dice ser de este aparato, pero no lo es.",
  destino_en_claro: "La imagen viajaría sin cifrar.",
  destino_no_permitido: "Ese destino no está permitido.",
  solo_local: "Elegiste que nada salga de este aparato.",
  capa_sin_permiso: "No has permitido buscar en la pantalla fuera de este aparato.",
  neurona_ajena: "Esa neurona no es de tu cuenta.",
  sin_consentimiento: "Falta tu permiso para enviar la imagen a ese receptor.",
  contrasenas_sin_tapar: "No se pudieron tapar las contraseñas de la imagen.",
  captura_entera: "Elegiste compartir solo una parte de la pantalla.",
} as const satisfies Record<string, string>;
export type CodigoAnclaje = keyof typeof MOTIVO_ANCLAJE;
export type ResultadoAnclaje = { punto: Punto; fuente: "tabla" | FuenteVision; confianza: number } | { motivo: CodigoAnclaje; detalle: string };

export interface OpcionesAnclaje {
  tabla: TablaAnclaje | null;
  captura: CapturaAnclaje | null;
  motores: readonly MotorAnclaje[];
  ajustes: AjustesAnclaje;
  reloj?: RelojAnclaje;
  senal?: AbortSignal;
  /** El mismo en todos los intentos de una instrucción: comparten plazo y pulsaciones. */
  turno?: TurnoAnclaje;
}

export type RespuestaAnclaje = RespuestaMotor;

const RELOJ: RelojAnclaje = { ahora: () => Date.now(), programar: (ms, fn) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); } };

export function limitesAnclaje(a: AjustesAnclaje): LimitesAnclaje {
  const c = a.anclaje ?? {};
  const num = (v: unknown, d: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
  return { segundos: num(c.segundos, 20, 1, 60), pulsaciones: Math.round(num(c.pulsaciones, 2, 1, 5)), confianzaMinima: num(c.confianzaMinima, 0.6, 0.3, 1), motor: c.motor ?? null };
}

/** Plazo y pulsaciones de UNA instrucción. Quien pulsa llama antes a `pulsar()`: con `false`, no se pulsa. */
export class TurnoAnclaje {
  private hechas = 0;
  private readonly inicio: number;
  constructor(readonly limites: LimitesAnclaje, private readonly reloj: RelojAnclaje = RELOJ) { this.inicio = reloj.ahora(); }
  restanteMs(): number { return Math.max(0, this.limites.segundos * 1000 - (this.reloj.ahora() - this.inicio)); }
  get quedanPulsaciones(): boolean { return this.hechas < this.limites.pulsaciones; }
  pulsar(): boolean {
    if (!this.quedanPulsaciones || this.restanteMs() <= 0) return false;
    this.hechas += 1;
    return true;
  }
}

const VACIAS = new Set("el la los las un una de del al en the a an on in to of".split(" "));
const VERBOS = new Set("pulsa pulsar presiona toca clica haz clic busca encuentra senala click press tap find".split(" "));
const ROLES: Readonly<Record<string, RegExp>> = {
  boton: /button/i, button: /button/i, enlace: /link/i, link: /link/i, pestana: /tab$/i, tab: /tab$/i,
  campo: /text|search|combo/i, field: /text|search|combo/i, casilla: /check/i, checkbox: /check/i,
};
const palabras = (t: string): string[] =>
  quitarMarcas(normalizar(t)).split(/\s+/).map((p) => p.replace(/^["'«“‘¿¡(]+|["'»”’.,:;…!?)]+$/g, "")).filter((p) => p && !VACIAS.has(p));

/** Los elementos cuyo nombre es exactamente el pedido. Uno parecido no vale: «Publicar» no es «No publicar». */
function enTabla(instruccion: string, tabla: TablaAnclaje): InfoElemento[] {
  const todo = palabras(instruccion);
  const sinVerbo = todo.slice(Math.max(0, todo.findIndex((p) => !VERBOS.has(p))));
  const formas: { texto: string; rol?: RegExp }[] = [{ texto: todo.join(" ") }, { texto: sinVerbo.join(" ") }];
  const [primera, ultima] = [ROLES[sinVerbo[0]], ROLES[sinVerbo[sinVerbo.length - 1]]];
  if (primera) formas.push({ texto: sinVerbo.slice(1).join(" "), rol: primera });
  if (ultima) formas.push({ texto: sinVerbo.slice(0, -1).join(" "), rol: ultima });
  return tabla.entradas.map((e) => e.info).filter((info) => {
    const nombres = CLAVES_NOMBRE.map((k) => palabras(info[k] ?? "").join(" ")).filter(Boolean);
    return formas.some((f) => nombres.includes(f.texto) && (!f.rol || f.rol.test(info.role)));
  });
}

const dentro = (p: Punto, ancho: number, alto: number): boolean => p.x >= 0 && p.y >= 0 && p.x < ancho && p.y < alto;

/** Punto del motor → píxel del cuadro (densidad, rejilla 0-1000 y zona), o `null` si cae fuera. */
function aCuadro(r: RespuestaMotor, c: CapturaAnclaje, cuadro: { ancho: number; alto: number }): Punto | null {
  const rejilla = r.espacio === "norm1000";
  const [w, h] = rejilla ? [REJILLA, REJILLA] : [c.ancho, c.alto];
  if (!dentro(r, w + (rejilla ? 1 : 0), h + (rejilla ? 1 : 0))) return null;
  const z = c.zona ?? { x: 0, y: 0, w: cuadro.ancho, h: cuadro.alto };
  const g = new Mapeo(w, h, { id: 0, x: z.x, y: z.y, anchoPt: z.w, altoPt: z.h, escala: 1 }).aGlobal(r.x, r.y);
  const p = { x: Math.floor(g.x), y: Math.floor(g.y) };
  return dentro(p, cuadro.ancho, cuadro.alto) ? p : null;
}

const no = (motivo: CodigoAnclaje): ResultadoAnclaje => ({ motivo, detalle: MOTIVO_ANCLAJE[motivo] });
const ESCALONES: readonly FuenteVision[] = ["vision-local", "vision-malla", "externo"];

/** Encuentra el punto que pide la instrucción, o dice por qué no. Nunca lanza ni pasa del plazo. */
export async function resolverPunto(instruccion: string, o: OpcionesAnclaje): Promise<ResultadoAnclaje> {
  const { tabla, captura, ajustes, senal, reloj = RELOJ } = o;
  const turno = o.turno ?? new TurnoAnclaje(limitesAnclaje(ajustes), reloj);
  const { motor: preferido, confianzaMinima } = turno.limites;
  if (senal?.aborted) return no("cancelado");
  if (turno.restanteMs() <= 0) return no("tiempo_agotado");
  if (!turno.quedanPulsaciones) return no("sin_pulsaciones");

  const hallados = tabla ? enTabla(instruccion, tabla) : [];
  if (tabla && hallados.length === 1) {
    const [el] = hallados;
    if (el.enabled === false) return no("elemento_apagado");
    const punto = { x: el.x + Math.floor(el.w / 2), y: el.y + Math.floor(el.h / 2) };
    return dentro(punto, tabla.cuadro.ancho, tabla.cuadro.alto) ? { punto, fuente: "tabla", confianza: 1 } : no("fuera_de_pantalla");
  }

  if (!o.motores.length) return no("sin_motor");
  if (!captura?.imagen) return no("sin_captura");
  const cuadro = tabla?.cuadro ?? { ancho: captura.ancho, alto: captura.alto };
  const motores = [...o.motores].sort(
    (a, b) => ESCALONES.indexOf(a.fuente) - ESCALONES.indexOf(b.fuente) || Number(b.id === preferido) - Number(a.id === preferido),
  );

  // Un solo corte para el plazo y la persona: llega al motor y, si no hace caso, tampoco se le espera.
  const corte = new AbortController();
  const cancelar = () => corte.abort("cancelado");
  const cortado = new Promise<null>((r) => corte.signal.addEventListener("abort", () => r(null), { once: true }));
  const anular = reloj.programar(turno.restanteMs(), () => corte.abort("tiempo_agotado"));
  senal?.addEventListener("abort", cancelar, { once: true });
  let bloqueo: CodigoAnclaje | null = null;
  let fallo: CodigoAnclaje | null = null;
  try {
    for (const m of motores) {
      const veto = puedeSalir(captura, m, ajustes);
      if (veto) {
        bloqueo ??= veto;
        continue;
      }
      const peticion = { instruccion: m.fuente === "vision-local" ? instruccion : redactar(instruccion), imagen: captura.imagen, ancho: captura.ancho, alto: captura.alto };
      const pedir = async () => m.localizar(peticion, corte.signal);
      const r = await Promise.race([pedir().catch(() => null), cortado]);
      if (corte.signal.aborted) return no(corte.signal.reason as CodigoAnclaje);
      const punto = r && aCuadro(r, captura, cuadro);
      if (!r) fallo = "no_encontrado";
      else if (!punto) fallo = "fuera_de_pantalla";
      else if (!(r.confianza >= confianzaMinima && r.confianza <= 1)) fallo = "poca_confianza";
      else return { punto, fuente: m.fuente, confianza: r.confianza };
    }
    return no(fallo ?? bloqueo ?? "sin_motor");
  } finally {
    anular();
    senal?.removeEventListener("abort", cancelar);
  }
}
