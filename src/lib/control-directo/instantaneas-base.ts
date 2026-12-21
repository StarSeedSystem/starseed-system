/**
 * Piezas comunes del reflejo (órdenes instantáneas sin modelo): tipos, constantes, navegadores y
 * atajos por sistema. Las usan `instantaneas.ts` (inglés, como Freefall) e `instantaneas-es.ts`.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `instant.py`.
 */

import type { Plataforma } from "./gramatica-teclas";
import { S, W, quitarEspacios, rx } from "./gramatica-unicode";

export const VENTANA_REPETICION_MS = 15_000;
/** Una muesca de scroll: 3 líneas de 40 px en el espacio de la captura. */
export const PX_MUESCA = 120;
export const MUESCAS_POR_DEFECTO = 3;
export const MAX_MUESCAS = 30;
export const MAX_CARACTERES_ABRIR = 60;
/** Una página: esta parte del alto del cuadro, para que quede algo de contexto. */
export const FRACCION_PAGINA = 0.85;
export const MAX_PAGINAS = 10;

/** Acciones del historial universal del dock de StarSeed (funciones básicas). */
export type AccionDockReflejo = "atras" | "adelante" | "deshacer" | "rehacer";

/** Lo que pide una frase instantánea (`Intent`). */
export type Intencion =
  | { tipo: "open"; texto: string }
  | { tipo: "scroll"; dx: number; dy: number; paginas: number }
  | { tipo: "press"; teclas: string[] }
  | { tipo: "click"; boton: "left" | "right"; cuenta: 1 | 2 }
  | { tipo: "type"; texto: string }
  | { tipo: "repeat"; dx: number; dy: number; escala: number }
  | { tipo: "dock"; accion: AccionDockReflejo };

export interface UltimoScroll {
  /** Cuándo corrió (ms del mismo reloj que `ahora`). */
  t: number;
  dx: number;
  dy: number;
}

export interface OpcionesReflejo {
  /** El último scroll de la sesión: «otra vez» y «un poco más» solo valen 15 s después de él. */
  ultimoScroll?: UltimoScroll | null;
  /** Reloj en ms (el mismo que `ultimoScroll.t`). */
  ahora?: number | null;
  /** Sistema del destino: el zoom y los atajos usan cmd en macOS y ctrl en Windows y Linux. */
  plataforma?: Plataforma;
  /**
   * La app que recibe la entrada (la app destino o la que el cliente dice que está delante;
   * `null`: no se sabe). Buscar, atrás, adelante, recargar y pestaña nueva solo son instantáneos
   * en un navegador conocido. Dentro de StarSeed («StarSeed OS») atrás, adelante, deshacer y
   * rehacer usan el historial universal del dock.
   */
  app?: string | null;
}

export const scrollDe = (dy: number, paginas = 0, dx = 0): Intencion => ({ tipo: "scroll", dx, dy, paginas });

/** Plataforma efectiva (por defecto macOS, como el cerebro local de Freefall en un Mac). */
export function plataformaDe(p?: Plataforma): Plataforma {
  return p ?? "macos";
}

const NAVEGADORES = new Set([
  "chrome", "msedge", "edge", "arc", "orion", "zen", "zen browser", "duckduckgo", "librewolf", "tor browser",
  "mullvad browser", "waterfox", "floorp", "vivaldi", "sigmaos", "dia", "comet", "thorium", "yandex", "whale",
  "naver whale", "epiphany", "gnome web", "konqueror",
]);
// Familias con canales y ediciones: «Google Chrome Canary», «Firefox Developer Edition»…
const FAMILIA_NAVEGADOR = rx(
  `^(?:google${S}+chrome|chromium|microsoft${S}+edge|mozilla${S}+firefox|firefox|safari|brave(?:${S}+browser)?|opera)(?:${S}[^\\n]*)?$`,
);

/** `true` si `app` (nombre informado o de la app destino) es un navegador web conocido. */
export function esNavegador(app: string | null | undefined): boolean {
  if (typeof app !== "string") return false;
  const nombre = quitarEspacios(quitarEspacios(app).toLowerCase().replace(/\.exe$/, ""));
  return NAVEGADORES.has(nombre) || FAMILIA_NAVEGADOR.test(nombre);
}

/** `true` si la entrada va a la propia interfaz de StarSeed OS (no a una app nativa ni a un navegador). */
export function esStarSeed(app: string | null | undefined): boolean {
  if (typeof app !== "string") return false;
  const nombre = quitarEspacios(app).toLowerCase();
  return nombre === "starseed" || nombre === "starseed os" || nombre === "starseed-os";
}

export type Atajo = "find" | "back" | "forward" | "reload" | "new_tab" | "undo";

/** Estos atajos significan otra cosa fuera de un navegador (cmd+r es Ejecutar en Xcode y Responder en Mail). */
export const SOLO_NAVEGADOR: ReadonlySet<Atajo> = new Set(["find", "back", "forward", "reload", "new_tab"]);

/** Teclas de un atajo según el sistema. */
export function teclasAtajo(nombre: Atajo, plataforma?: Plataforma): string[] {
  const mac = plataformaDe(plataforma) === "macos";
  if (nombre === "back") return mac ? ["cmd", "["] : ["alt", "left"];
  if (nombre === "forward") return mac ? ["cmd", "]"] : ["alt", "right"];
  const tecla = { find: "f", reload: "r", new_tab: "t", undo: "z" }[nombre];
  return [mac ? "cmd" : "control", tecla];
}

/** Atajo de zoom según el sistema (ctrl en Windows y Linux). */
export function teclasZoom(acercar: boolean, plataforma?: Plataforma): string[] {
  const mod = plataformaDe(plataforma) === "macos" ? "cmd" : "control";
  return [mod, acercar ? "=" : "-"];
}

/** Texto entre comillas (rectas, tipográficas o angulares), o `null`. */
export function entreComillas(texto: string): string | null {
  const s = quitarEspacios(texto);
  if (s.length >= 2 && s[0] === s[s.length - 1] && (s[0] === '"' || s[0] === "'" || s[0] === "“")) return s.slice(1, -1);
  if (s.length >= 2 && s[0] === "“" && s[s.length - 1] === "”") return s.slice(1, -1);
  if (s.length >= 2 && s[0] === "«" && s[s.length - 1] === "»") return s.slice(1, -1);
  return null;
}

/** «a» delante de una palabra completa (frontera Unicode, como `\b` de Python). */
export const FRONTERA = `(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`;

/** Repite el último scroll si fue hace menos de 15 s y movió algo. */
export function repeticion(op: OpcionesReflejo, escala: number): Intencion | null {
  const u = op.ultimoScroll;
  if (!u || op.ahora === null || op.ahora === undefined) return null;
  const pasado = op.ahora - u.t;
  if (pasado >= 0 && pasado <= VENTANA_REPETICION_MS && (u.dx || u.dy)) return { tipo: "repeat", dx: u.dx, dy: u.dy, escala };
  return null;
}
