// (SEG1111T) Puente del anfitrión con la sesión NATIVA de «prestar ventana».
//
// Desde SEG1111T la app nativa solo deja ver y teclear en una ventana si la persona abrió una sesión
// de préstamo en ese aparato con un diálogo nativo (Rust: `prestamo_ventana_iniciar`). Este módulo:
// - pide esa sesión (`pedirPrestamo`): Rust enseña el diálogo y, con «Prestar», devuelve un token
//   opaco y las ventanas que la persona vio;
// - traduce las órdenes del anfitrión (`OrdenVentana`) a los comandos nativos con ese token;
// - reconoce los rechazos `prestamo:…` de Rust para que el anfitrión pare en vez de reintentar.
// La web no decide nada de la sesión: si Rust dice que no, es no.
import type { OrdenVentana, RespuestaVentana } from "./anfitrion";

/** Invocador de comandos de Tauri (`window.__TAURI__.core.invoke` o un doble en las pruebas). */
export type Invocar = (comando: string, args?: Record<string, unknown>) => Promise<unknown>;

/** Ventana prestada tal como la devuelve Rust (`VentanaInfo`). */
export type VentanaNativa = { id: number; app_name: string; title: string };

/** Lo que devuelve `prestamo_ventana_iniciar` con el «Prestar» de la persona. */
export type SesionNativa = { token: string; ventanas: VentanaNativa[]; inactividad_ms: number; duracion_max_ms: number };

/** Códigos de rechazo de Rust (`prestamo_ventana_logica::Rechazo::codigo` y los de `ventana_remota.rs`). */
export type CodigoPrestamo =
  | "sin-sesion" | "token" | "origen" | "origen-no-permitido" | "ventana-ajena" | "caducada" | "parada"
  | "pendiente" | "espera" | "sin-ventanas" | "sin-indicador" | "entrada-segura" | "tapada" | "sin-foco" | "ventana-oculta";

/** Rechazos tras los que la sesión ya no sirve: el anfitrión debe parar (no reintentar). */
export const RECHAZOS_QUE_CIERRAN: ReadonlySet<CodigoPrestamo> = new Set<CodigoPrestamo>([
  "sin-sesion", "token", "origen", "origen-no-permitido", "caducada", "parada",
]);

/** Error con el código `prestamo:…` que mandó Rust (o que este módulo detectó antes de llamar). */
export class RechazoPrestamo extends Error {
  constructor(readonly codigo: CodigoPrestamo, mensaje: string) {
    super(mensaje);
    this.name = "RechazoPrestamo";
  }
}

/** Código `prestamo:<código>` al principio de un error de Rust, o `null`. */
export function codigoPrestamo(error: unknown): CodigoPrestamo | null {
  if (error instanceof RechazoPrestamo) return error.codigo;
  const texto = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  const m = /^prestamo:([a-z-]+)/.exec(texto);
  return m ? (m[1] as CodigoPrestamo) : null;
}

/** ¿Este error quiere decir que la sesión de préstamo terminó o nunca existió? */
export function esRechazoQueCierra(error: unknown): boolean {
  const c = codigoPrestamo(error);
  return c !== null && RECHAZOS_QUE_CIERRAN.has(c);
}

function comoRechazo(error: unknown): unknown {
  const c = codigoPrestamo(error);
  if (c === null || error instanceof RechazoPrestamo) return error;
  return new RechazoPrestamo(c, typeof error === "string" ? error : (error as Error).message);
}

/**
 * Pide a la app nativa prestar ventanas de `apps` (o solo las `ventanas` indicadas) a `destino`.
 * Resuelve con la sesión si la persona pulsó «Prestar» en el diálogo nativo; si no, rechaza con
 * `RechazoPrestamo` (`espera`, `pendiente`, `sin-ventanas`, `origen-no-permitido`…).
 */
export async function pedirPrestamo(
  invocar: Invocar,
  pedido: { apps: string[]; destino: string; ventanas?: number[] },
): Promise<SesionNativa> {
  try {
    const r = (await invocar("prestamo_ventana_iniciar", { apps: pedido.apps, ventanas: pedido.ventanas ?? null, destino: pedido.destino })) as SesionNativa;
    if (!r || typeof r.token !== "string" || !Array.isArray(r.ventanas)) throw new Error("respuesta nativa sin sesión");
    return r;
  } catch (e) {
    throw comoRechazo(e);
  }
}

/** Deja de prestar (siempre se puede; no necesita token). */
export async function dejarDePrestar(invocar: Invocar): Promise<void> {
  await invocar("prestamo_ventana_parar");
}

/** (UNI1223A) Por qué el aparato no hizo lo pedido, en palabras para quien está usando la ventana desde fuera. */
export function explicarPrestamo(error: unknown): string {
  switch (codigoPrestamo(error)) {
    case "sin-ventanas": return "Esa app no está abierta en el otro aparato. Ábrela allí y vuelve a pedirla.";
    case "espera": return "En el otro aparato se dijo que no. Se puede volver a pedir en 30 segundos.";
    case "pendiente": return "En el otro aparato ya hay un aviso esperando respuesta.";
    case "sin-indicador": return "Ese aparato no puede enseñar el aviso de préstamo, y sin él no se presta.";
    case "entrada-segura": return "En el otro aparato hay una contraseña a la vista: hay que escribirla allí.";
    case "tapada": return "Otra ventana tapa esta en el otro aparato, así que el clic no llegó.";
    case "sin-foco": return "Haz clic en la ventana antes de escribir.";
    case "ventana-oculta": return "La ventana está minimizada en el otro aparato.";
    case null: break;
    default: return "El préstamo de la ventana terminó en el otro aparato.";
  }
  const texto = typeof error === "string" ? error : error instanceof Error ? error.message : "";
  if (/no soportado|not found|not allowed/i.test(texto)) return "El otro aparato necesita la última versión de la app de StarSeed OS para esto.";
  return texto || "El otro aparato no pudo hacerlo.";
}

/** (UNI1223A) Nombres de las apps abiertas en este aparato (nunca títulos), si la persona dice «Enseñar». */
export async function pedirAppsAbiertas(invocar: Invocar): Promise<string[]> {
  try {
    const r = await invocar("prestamo_apps_abiertas");
    return Array.isArray(r) ? r.filter((x): x is string => typeof x === "string") : [];
  } catch (e) {
    throw comoRechazo(e);
  }
}

/** Teclas sin letra que Rust admite (`tecla_permitida`), con el nombre de `KeyboardEvent.key`. */
export const TECLAS_SIN_LETRA: ReadonlySet<string> = new Set([
  "Enter", "Backspace", "Delete", "Tab", "Escape", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

/** Ancho y alto de un PNG en base64, leídos de su cabecera (IHDR). */
export function tamanoPng(base64: string): { ancho: number; alto: number } | null {
  try {
    const b = atob(base64.slice(0, 32));
    if (b.length < 24 || b.slice(1, 4) !== "PNG") return null;
    const en = (i: number) => ((b.charCodeAt(i) << 24) | (b.charCodeAt(i + 1) << 16) | (b.charCodeAt(i + 2) << 8) | b.charCodeAt(i + 3)) >>> 0;
    const ancho = en(16);
    const alto = en(20);
    return ancho > 0 && alto > 0 ? { ancho, alto } : null;
  } catch {
    return null;
  }
}

const diezmilesimas = (n: number, largo: number): number => Math.max(0, Math.min(10_000, Math.round((n / largo) * 10_000)));

/**
 * `capturar` para `crearAnfitrion`: manda cada orden a Rust con el token de la sesión nativa.
 * - `capturar_ventana` → PNG en base64 (`datos`) al ancho pedido; el alto es el de la imagen, no el pedido.
 * - `entrada_ventana`: clic (ratón «pulsar» con x, y en píxeles del último fotograma), texto (tecla
 *   imprimible) y las teclas de `TECLAS_SIN_LETRA`. El resto de entradas no se manda: Rust no las admite.
 *   (UNI1223A) Quien mira no sabe dónde está la ventana en esta pantalla: el clic va en diezmilésimas de
 *   la ventana (`click-ventana`) y Rust pone el punto de pantalla.
 * Una ventana que no está en la sesión se rechaza aquí mismo (`ventana-ajena`) y Rust lo vuelve a
 * comprobar por su cuenta.
 */
export function crearCapturaNativa(invocar: Invocar, sesion: SesionNativa): (orden: OrdenVentana) => Promise<RespuestaVentana> {
  const prestadas = new Set(sesion.ventanas.map((v) => v.id));
  let fotograma: { ancho: number; alto: number } | null = null;
  return async (orden) => {
    const id = Number(orden.ventana);
    if (!Number.isInteger(id) || !prestadas.has(id)) {
      throw new RechazoPrestamo("ventana-ajena", `prestamo:ventana-ajena · la ventana ${orden.ventana} no está prestada`);
    }
    try {
      if (orden.comando === "capturar_ventana") {
        const png = (await invocar("capturar_ventana", { token: sesion.token, id, anchoMax: orden.ancho })) as string;
        fotograma = tamanoPng(png) ?? { ancho: orden.ancho, alto: orden.alto };
        return { ...fotograma, datos: png, bytes: typeof png === "string" ? png.length : 0 };
      }
      const e = orden.entrada;
      if (e.tipo === "raton" && e.accion === "pulsar" && (e.boton ?? 0) === 0 && fotograma && typeof e.x === "number" && typeof e.y === "number") {
        const { ancho, alto } = fotograma;
        await invocar("entrada_ventana", { token: sesion.token, id, tipo: "click-ventana", x: diezmilesimas(e.x, ancho), y: diezmilesimas(e.y, alto), texto: null });
        return { aceptada: true };
      }
      if (e.tipo === "teclado" && e.accion === "pulsar" && typeof e.tecla === "string" && [...e.tecla].length === 1) {
        await invocar("entrada_ventana", { token: sesion.token, id, tipo: "texto", x: null, y: null, texto: e.tecla });
        return { aceptada: true };
      }
      if (e.tipo === "teclado" && e.accion === "pulsar" && typeof e.tecla === "string" && TECLAS_SIN_LETRA.has(e.tecla)) {
        await invocar("entrada_ventana", { token: sesion.token, id, tipo: "tecla", x: null, y: null, texto: e.tecla });
        return { aceptada: true };
      }
      return { aceptada: false };
    } catch (err) {
      throw comoRechazo(err);
    }
  };
}
