/**
 * Atajos del control directo dentro de StarSeed: qué tecla pide qué y qué combinaciones no se pueden usar.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallCore/Shortcuts.swift` (`Shortcut`, `ShortcutRules.known` y `conflict`).
 *
 * Funciones puras. Los ajustes viajan con la cuenta, así que la tabla del sistema junta macOS, Windows
 * y Linux. Esc dos veces no pasa por aquí: es `registrarEsc`, siempre activo.
 */

import { CODIGOS_TECLA, MODIFICADORES, normalizarTecla, parsearCombo } from "./gramatica-teclas";
import type { AjustesAtajosControl } from "./perfil";

export type AccionAtajo = keyof AjustesAtajosControl;
export type AccionGlobal = "pararTodo" | "paradaExtra" | "hablar" | "abrir";

/** Lo que se lee de un `KeyboardEvent`. */
export type TeclaPulsada = Pick<KeyboardEvent, "key" | "ctrlKey" | "altKey" | "shiftKey" | "metaKey"> &
  Partial<Pick<KeyboardEvent, "code" | "getModifierState">>;

export interface ConflictoAtajo {
  acciones: AccionAtajo[]; combo: string; mensaje: string;
  /** `true`: no se usa. `false`: solo un aviso. */
  bloquea: boolean;
}

/** Los ajustes de fábrica guardan estos nombres; aquí son `defaultTalk` y `defaultOpen` de Freefall. */
export const COMBOS_DE_FABRICA: Readonly<Record<string, string>> = { say: "ctrl+space", open: "shift+cmd+space" };

const ETIQUETA: Readonly<Record<AccionAtajo, string>> = {
  hablar: "Hablar", abrir: "Abrir", pararTodo: "Parar todo", paradaExtra: "Parada extra", confirmar: "Confirmar", cancelar: "Cancelar",
};
/** Parar va primero: si dos acciones comparten combinación, gana la parada. */
const ORDEN_GLOBAL: readonly AccionGlobal[] = ["pararTodo", "paradaExtra", "hablar", "abrir"];

interface Combo { mods: string; codigo: number }
const firma = (ctrl: boolean, alt: boolean, shift: boolean, cmd: boolean) => `${+ctrl}${+alt}${+shift}${+cmd}`;

/** `Shortcut(combo)`: modificadores más UNA tecla; `null` si no llega a serlo. «Delete» es suprimir, como en el navegador. */
function leerCombo(combo: string): Combo | null {
  const texto = (COMBOS_DE_FABRICA[combo] ?? combo).toLowerCase().replace(/\bsupr\b/g, "del");
  const teclas = parsearCombo(texto, { plataforma: "windows" });
  const otras = teclas?.filter((t) => !MODIFICADORES.has(t)) ?? [];
  if (!teclas || otras.length !== 1) return null;
  const hay = (m: string) => teclas.includes(m) || teclas.includes(`right${m}`);
  return { mods: firma(hay("control"), hay("option"), hay("shift"), hay("cmd")), codigo: CODIGOS_TECLA[otras[0]] };
}

const clave = (c: Combo) => `${c.mods}:${c.codigo}`;
const CTRL_O_CMD = "q cerrar la app|w cerrar la ventana|c copiar|v pegar|x cortar|z deshacer|a seleccionar todo|s guardar|p imprimir|n ventana nueva|o abrir un archivo|f buscar|t pestaña nueva|tab cambiar de app o de pestaña";
const DEL_SISTEMA: ReadonlyArray<readonly [combo: string, uso: string, bloquea?: false]> = [
  ...CTRL_O_CMD.split("|").flatMap((l) => {
    const i = l.indexOf(" ");
    return ["cmd", "ctrl"].map((m) => [`${m}+${l.slice(0, i)}`, l.slice(i + 1)] as const);
  }),
  ["cmd+space", "Spotlight"], ["option+cmd+space", "buscar en el Finder"], ["ctrl+cmd+space", "emojis y símbolos"],
  ["shift+cmd+tab", "cambiar de app"], ["cmd+`", "cambiar de ventana"], ["shift+cmd+q", "cerrar la sesión"],
  ["ctrl+cmd+q", "bloquear la pantalla"], ["cmd+h", "ocultar la app"], ["option+cmd+h", "ocultar las demás"],
  ["cmd+m", "minimizar"], ["cmd+,", "los ajustes de cada app"], ["ctrl+cmd+f", "pantalla completa"], ["shift+cmd+z", "rehacer"],
  ["shift+cmd+3", "capturar la pantalla"], ["shift+cmd+4", "capturar la pantalla"], ["shift+cmd+5", "capturar la pantalla"],
  ["shift+cmd+/", "la ayuda"], ["ctrl+up", "Mission Control"], ["ctrl+down", "las ventanas de la app"],
  ["ctrl+left", "cambiar de espacio"], ["ctrl+right", "cambiar de espacio"],
  ["alt+f4", "cerrar la ventana"], ["alt+tab", "cambiar de ventana"], ["ctrl+alt+del", "la pantalla de seguridad"],
  ["cmd+l", "bloquear la pantalla"], ["cmd+d", "enseñar el escritorio"],
  ["ctrl+space", "cambiar de teclado, si hay más de uno", false], ["ctrl+option+space", "cambiar de teclado, si hay más de uno", false],
];
const TABLA_SISTEMA = new Map(DEL_SISTEMA.map(([combo, uso, bloquea]) => [clave(leerCombo(combo)!), { uso, bloquea: bloquea !== false }]));
const TECLAS_F = new Set(Array.from({ length: 12 }, (_, i) => CODIGOS_TECLA[`f${i + 1}`]));

/** Por qué una combinación no vale para una acción global (`ShortcutRules.conflict`), o `null`. */
function reparo(combo: string): Pick<ConflictoAtajo, "mensaje" | "bloquea"> | null {
  const c = leerCombo(combo);
  if (!c) return { mensaje: `«${combo}» no es una combinación completa: hace falta una tecla además de Ctrl, Alt, Mayús o Cmd.`, bloquea: true };
  if (c.codigo === CODIGOS_TECLA.escape) return { mensaje: "Esc se reserva para parar: Esc dos veces siempre lo para todo.", bloquea: true };
  if (/^00.0$/.test(c.mods) && !TECLAS_F.has(c.codigo)) return { mensaje: `«${combo}» saltaría al escribir: añade Ctrl, Alt o Cmd.`, bloquea: true };
  const s = TABLA_SISTEMA.get(clave(c));
  return s ? { mensaje: `«${COMBOS_DE_FABRICA[combo] ?? combo}» la usa el sistema para ${s.uso}.`, bloquea: s.bloquea } : null;
}

/** Combinaciones repetidas entre acciones, incompletas, que saltarían al escribir o que son del sistema. */
export function conflictos(atajos: AjustesAtajosControl): ConflictoAtajo[] {
  const salida: ConflictoAtajo[] = [];
  const vistos = new Map<string, AccionAtajo[]>();
  for (const accion of Object.keys(ETIQUETA) as AccionAtajo[]) {
    const combo = atajos[accion];
    if (!combo) continue;
    const c = leerCombo(combo);
    if (c) vistos.set(clave(c), [...(vistos.get(clave(c)) ?? []), accion]);
    // Confirmar y cancelar solo valen con la pastilla a la vista: Intro y Esc son suyas.
    if (accion === "confirmar" || accion === "cancelar" || combo === "esc esc") continue;
    const r = reparo(combo);
    if (r) salida.push({ acciones: [accion], combo, ...r });
  }
  for (const acciones of vistos.values()) {
    if (acciones.length < 2) continue;
    const nombres = acciones.map((a) => ETIQUETA[a]).join(" y ");
    salida.push({ acciones, combo: atajos[acciones[0]]!, mensaje: `${nombres} usan la misma combinación: cada una necesita la suya.`, bloquea: true });
  }
  return salida;
}

const DE_CODE: Readonly<Record<string, string>> = { Backquote: "`", BracketLeft: "[", BracketRight: "]" };
/** ¿Este `keydown` es exactamente esa combinación? */
export function coincideAtajo(evento: TeclaPulsada, combo: string | null | undefined): boolean {
  const c = combo ? leerCombo(combo) : null;
  if (!c || c.mods !== firma(evento.ctrlKey, evento.altKey, evento.shiftKey, evento.metaKey)) return false;
  const alfanumerica = /^[a-z0-9]$/i.test(evento.key);
  // AltGr llega como Ctrl+Alt en Windows: «@» o «€» se están escribiendo, no son un atajo.
  if (evento.ctrlKey && evento.altKey && evento.key.length === 1 && evento.key !== " " && !alfanumerica && evento.getModifierState?.("AltGraph")) return false;
  const codigo = (nombre: string) => CODIGOS_TECLA[normalizarTecla(nombre, { plataforma: "windows" }) ?? ""];
  if (codigo(evento.key === " " ? "space" : evento.key) === c.codigo) return true;
  if (alfanumerica || !evento.code) return false;
  // Mayús, Alt u otro teclado cambian el carácter: entonces cuenta la tecla física.
  return codigo(DE_CODE[evento.code] ?? evento.code.replace(/^(Key|Digit)/, "")) === c.codigo;
}

/** La acción global que pide esta tecla. Una combinación bloqueada (del sistema o de escribir) nunca actúa. */
export function accionDeTecla(evento: TeclaPulsada, atajos: AjustesAtajosControl): AccionGlobal | null {
  return ORDEN_GLOBAL.find((a) => coincideAtajo(evento, atajos[a]) && !reparo(atajos[a]!)?.bloquea) ?? null;
}
