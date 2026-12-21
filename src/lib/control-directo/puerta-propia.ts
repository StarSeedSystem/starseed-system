/**
 * FF1221N1 · FFS1221-09/10/11 — La puerta nativa de entrada PROPIA vista desde la web: los cuatro comandos de Tauri
 * (`control_entrada_propia.rs`), el `PuertoNativo` real del ejecutor y la tabla nativa `#N` de la app al frente.
 *
 * Lo que decide de verdad vive en Rust (`decidir`): esta capa solo llama, normaliza y traduce. La puerta está APAGADA de
 * fábrica y solo la enciende la persona en ESTE aparato: `ponerPuertaPropia(true)` hace que Rust enseñe un diálogo NATIVO
 * (la página no puede contestarlo). El estado no se guarda en el almacenamiento web ni viaja con la cuenta (`SYNCED_KEYS` no lo
 * conoce; una prueba lo vigila). Fuera de la app nativa no hay invocador y todo contesta «no hay puerta».
 * Sin efectos al importar.
 */

import type { CodigoEjecucion } from "./ejecutor-dom";
import type { LlamadaEntradaPropia, PuertoNativo } from "./ejecutor";
import { tablaDeElementos, type TablaElementos } from "./gramatica-tipos";
import type { GeometriaPantalla } from "./mapeo";
import { lineasTabla, MAX_ELEMENTOS, type InfoElemento } from "./tabla-elementos";

/**
 * LA tabla de los comandos de la puerta propia con sus argumentos EXACTOS (Tauri 2 los pasa en camelCase; todos son de
 * una palabra). La vigila `puerta-propia-1221.test.ts` contra las firmas de Rust, lib.rs, build.rs y la capability.
 */
export const COMANDOS_PUERTA_PROPIA: Readonly<Record<string, readonly string[]>> = {
  control_entrada_propia: ["sobre"],
  control_puerta_propia_estado: [],
  control_puerta_propia_poner: ["encender"],
  control_tabla_elementos_propia: [],
};

/** Clave del ajuste en el lado nativo (`puerta-propia.json`). NO es una clave del almacenamiento web ni de `SYNCED_KEYS`. */
export const ARCHIVO_PUERTA_PROPIA = "puerta-propia.json";

export type Invocar = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

/** El `invoke` de Tauri si corre dentro de la app nativa; `null` en el navegador o el servidor. */
export function invocadorTauri(): Invocar | null {
  const t = (globalThis as { __TAURI__?: { core?: { invoke?: Invocar } } }).__TAURI__;
  return typeof t?.core?.invoke === "function" ? t.core.invoke : null;
}

export interface EstadoPuertaPropia {
  concedida: boolean;
  parada: boolean;
  /** `macos-cgevent`, `linux-xtest`, `windows-sendinput`, `android-accesibilidad` o `sin-soporte`. */
  motor: string;
  soporte: boolean;
  /** `null` = este sistema no lo sabe. */
  permisoSistema: boolean | null;
  pantallaBloqueada: boolean | null;
  focoContrasena: boolean | null;
  /** Hay vigía de entrada física (pausa 3 s y Esc×2). */
  vigia: boolean;
  /** Ms que quedan de pausa por tu entrada, si la hay. */
  pausaMs: number | null;
}

/** Sin app nativa (o sin respuesta): no hay puerta. */
export const SIN_PUERTA: EstadoPuertaPropia = {
  concedida: false,
  parada: false,
  motor: "sin-soporte",
  soporte: false,
  permisoSistema: null,
  pantallaBloqueada: null,
  focoContrasena: null,
  vigia: false,
  pausaMs: null,
};

const tri = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);

/** Lee lo que contesta Rust sin fiarse de su forma: lo que no es exactamente `true` no enciende nada. */
export function normalizarEstado(v: unknown): EstadoPuertaPropia {
  if (!v || typeof v !== "object") return SIN_PUERTA;
  const o = v as Record<string, unknown>;
  const motor = typeof o.motor === "string" && /^[a-z0-9-]{1,40}$/.test(o.motor) ? o.motor : "sin-soporte";
  return {
    concedida: o.concedida === true,
    parada: o.parada === true,
    motor,
    soporte: o.soporte === true && motor !== "sin-soporte",
    permisoSistema: tri(o.permiso_sistema),
    pantallaBloqueada: tri(o.pantalla_bloqueada),
    focoContrasena: tri(o.foco_contrasena),
    vigia: o.vigia === true,
    pausaMs: typeof o.pausa_ms === "number" && Number.isFinite(o.pausa_ms) && o.pausa_ms > 0 ? Math.round(o.pausa_ms) : null,
  };
}

export async function leerEstadoPuertaPropia(invocar: Invocar | null = invocadorTauri()): Promise<EstadoPuertaPropia> {
  if (!invocar) return SIN_PUERTA;
  try {
    return normalizarEstado(await invocar("control_puerta_propia_estado"));
  } catch {
    return SIN_PUERTA;
  }
}

/** Encender (Rust enseña el diálogo nativo y solo con su «Sí» enciende) o apagar (sin diálogo). */
export async function ponerPuertaPropia(
  encender: boolean,
  invocar: Invocar | null = invocadorTauri(),
): Promise<{ ok: true; estado: EstadoPuertaPropia } | { ok: false; motivo: string }> {
  if (!invocar) return { ok: false, motivo: "solo-app-nativa" };
  try {
    return { ok: true, estado: normalizarEstado(await invocar("control_puerta_propia_poner", { encender })) };
  } catch (e) {
    const texto = typeof e === "string" ? e : e instanceof Error ? e.message : "fallo";
    return { ok: false, motivo: texto.split(":")[0].slice(0, 60) || "fallo" };
  }
}

/** Texto de la persona para cada `motivo` del lado nativo (`Rechazo::codigo()`). */
export const MOTIVOS_NATIVOS: Readonly<Record<string, string>> = {
  sobre_invalido: "la orden no tiene una forma válida",
  puerta_apagada: "la puerta nativa propia está apagada en este aparato (se enciende en Ajustes → Astraura → Control directo)",
  puerta_parada: "paraste la puerta con Esc dos veces; vuelve a encenderla para seguir",
  sin_permiso_sistema: "falta el permiso del sistema (Accesibilidad) para StarSeed en este aparato",
  pantalla_bloqueada: "la pantalla está bloqueada (o no se puede saber): no se toca nada",
  secure_field: "hay un campo de contraseña con el foco (o no se puede saber): nunca se escribe ahí",
  pausa_local: "estás usando el ratón o el teclado: pausa de 3 segundos",
  combo_prohibido: "esa combinación de teclas (bloquear, cerrar sesión, forzar salida) no se pulsa en segundo plano",
  sin_soporte: "este sistema todavía no sabe hacer eso sin mover tu puntero o sin su motor nativo",
  fallo_sistema: "el sistema no aceptó la acción",
  stale_target: "el elemento ya no es el que se listó: hay que volver a mirar",
  own_window: "eso tocaría a StarSeed misma (un diálogo suyo abierto, su ventana o StarSeed al frente): nunca se toca",
  sin_vigia: "este aparato no puede ver tu ratón ni tu teclado (sin pausa ni Esc×2): no se conduce; usa #N",
  sesion_remota: "hay una sesión de control remoto viva en este aparato: la puerta propia espera a que acabe",
};

/** El código de ejecución de StarSeed/Freefall que corresponde a un rechazo nativo. */
export function codigoDeMotivoNativo(motivo: string | undefined): CodigoEjecucion {
  switch (motivo) {
    case "secure_field":
      return "secure_field";
    case "stale_target":
      return "stale_target";
    case "pausa_local":
      return "input_nack";
    case "puerta_parada":
      return "stopped";
    case "puerta_apagada":
    case "sin_permiso_sistema":
      return "native_gate_missing";
    case "sin_vigia":
      return "native_gate_missing";
    case "pantalla_bloqueada":
    case "combo_prohibido":
    case "own_window":
    case "sesion_remota":
      return "level_denied";
    case "sobre_invalido":
      return "bad_command";
    default:
      return "no_target_app";
  }
}

/** Tope del `detalle` nativo que se enseña (Rust ya lo corta a 100). */
const MAX_DETALLE = 100;

/** El `detalle` de un rechazo nativo (por qué lo dijo el motor): una línea corta, o nada. */
export function detalleNativo(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const d = (v.split(/\r?\n/)[0] ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, MAX_DETALLE);
  return d || null;
}

/**
 * `secure_field: hay un campo…` (el código delante: `pareceCampoSeguro` y los registros lo leen). Con el `detalle` del
 * motor (FF1221NI), detrás entre paréntesis: `stale_target: … (stale_target: label changed)`.
 */
export function motivoLegible(motivo: string | undefined, detalle?: string | null): string {
  const m = motivo ?? "fallo_sistema";
  const base = `${m}: ${MOTIVOS_NATIVOS[m] ?? "el sistema no aceptó la acción"}`;
  const d = detalleNativo(detalle);
  return d ? `${base} (${d})` : base;
}

/**
 * El `PuertoNativo` real: `puertaPropia()` = concedida y con motor (una puerta parada sigue «existiendo»: Rust contesta
 * `puerta_parada` y la persona lo ve); `invocar` manda el sobre y normaliza la respuesta.
 */
export function crearPuertoNativo(invocar: Invocar | null = invocadorTauri()): PuertoNativo {
  return {
    puertaPropia: async () => {
      const e = await leerEstadoPuertaPropia(invocar);
      return e.concedida && e.soporte;
    },
    invocar: async (llamada: LlamadaEntradaPropia) => {
      if (!invocar) return { ok: false, motivo: motivoLegible("puerta_apagada") };
      const r = (await invocar(llamada.comando, { sobre: llamada.args.sobre })) as { ok?: unknown; motivo?: unknown; detalle?: unknown; observado?: unknown } | null;
      if (r?.ok === true) {
        const observado: Record<string, string> = {};
        if (r.observado && typeof r.observado === "object") {
          for (const [k, v] of Object.entries(r.observado as Record<string, unknown>)) if (typeof v === "string") observado[k] = v.slice(0, 200);
        }
        return Object.keys(observado).length ? { ok: true, observado } : { ok: true };
      }
      const motivo = typeof r?.motivo === "string" ? r.motivo : "fallo_sistema";
      return { ok: false, motivo: motivoLegible(motivo, detalleNativo(r?.detalle)) };
    },
  };
}

// ── Tabla nativa `#N` ─────────────────────────────────────────────────────────

export interface FilaNativa {
  n: number;
  rol: string;
  nombre: string;
  /** Puntos GLOBALES de la pantalla. */
  x: number;
  y: number;
  w: number;
  h: number;
  habilitado: boolean;
  capa?: "menu" | "popover" | "sheet" | "dialog";
  seguro: boolean;
  valor?: string;
}

export interface TablaNativa {
  tabla: string;
  app?: string;
  filas: FilaNativa[];
  recortada: boolean;
  /**
   * (FF1221NI) Sin el campo: puntos/píxeles GLOBALES de la pantalla. `"ventana"`: rectángulos relativos a la ventana
   * (Linux en Wayland), que no se pueden pasar a la pantalla: las filas salen sin posición y solo valen por `#N`.
   */
  coordenadas?: "ventana";
}

const CAPAS_VALIDAS = new Set(["menu", "popover", "sheet", "dialog"]);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);

/** Lee la tabla de Rust sin fiarse: filas mal formadas fuera, nunca el valor de una fila segura, máximo 150. */
export function normalizarTabla(v: unknown): TablaNativa | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  if (typeof o.tabla !== "string" || !/^[a-z0-9]{1,16}$/i.test(o.tabla) || !Array.isArray(o.filas)) return null;
  const filas: FilaNativa[] = [];
  for (const f of o.filas.slice(0, MAX_ELEMENTOS)) {
    if (!f || typeof f !== "object") continue;
    const r = f as Record<string, unknown>;
    const [n, x, y, w, h] = [num(r.n), num(r.x), num(r.y), num(r.w), num(r.h)];
    if (![n, x, y, w, h].every(Number.isFinite) || n < 1 || typeof r.rol !== "string") continue;
    const seguro = r.seguro !== false;
    const fila: FilaNativa = { n: Math.round(n), rol: r.rol.slice(0, 60), nombre: typeof r.nombre === "string" ? r.nombre.slice(0, 120) : "", x, y, w, h, habilitado: r.habilitado !== false, seguro };
    if (typeof r.capa === "string" && CAPAS_VALIDAS.has(r.capa)) fila.capa = r.capa as FilaNativa["capa"];
    if (!seguro && typeof r.valor === "string" && r.valor) fila.valor = r.valor.slice(0, 120);
    filas.push(fila);
  }
  // Un espacio de coordenadas que no se entiende cuenta como «ventana» (falla cerrado: sin posición antes que una falsa).
  const ventana = o.coordenadas !== undefined && o.coordenadas !== null && o.coordenadas !== "pantalla";
  return {
    tabla: o.tabla,
    ...(typeof o.app === "string" ? { app: o.app.slice(0, 200) } : {}),
    filas,
    recortada: o.recortada === true,
    ...(ventana ? { coordenadas: "ventana" as const } : {}),
  };
}

export async function leerTablaPropia(invocar: Invocar | null = invocadorTauri()): Promise<{ ok: true; tabla: TablaNativa } | { ok: false; motivo: string }> {
  if (!invocar) return { ok: false, motivo: "puerta_apagada" };
  try {
    const r = (await invocar("control_tabla_elementos_propia")) as { ok?: unknown; motivo?: unknown; tabla?: unknown } | null;
    if (r?.ok !== true) return { ok: false, motivo: typeof r?.motivo === "string" ? r.motivo : "fallo_sistema" };
    const tabla = normalizarTabla(r.tabla);
    return tabla ? { ok: true, tabla } : { ok: false, motivo: "fallo_sistema" };
  } catch {
    return { ok: false, motivo: "fallo_sistema" };
  }
}

/**
 * Las filas como las ve el modelo (`InfoElemento`, el mismo formato que la tabla del DOM): el rectángulo pasa de puntos
 * globales al cuadro en el que escribe (si hay pantalla y cuadro; si no, en puntos). Una fila segura nunca lleva valor.
 */
export function infosDeTablaNativa(t: TablaNativa, pantalla?: GeometriaPantalla | null, cuadro?: { ancho: number; alto: number } | null): InfoElemento[] {
  // Rectángulos de ventana (Wayland): sin posición (NaN). Ni el prompt ni el «qué hay bajo el clic» de la sesión y la
  // compuerta (que saltan lo no finito) se fían de un sitio inventado.
  const sinPosicion = t.coordenadas === "ventana";
  const sx = pantalla && cuadro ? cuadro.ancho / Math.max(1, pantalla.anchoPt) : 1;
  const sy = pantalla && cuadro ? cuadro.alto / Math.max(1, pantalla.altoPt) : 1;
  const ox = pantalla && cuadro ? pantalla.x : 0;
  const oy = pantalla && cuadro ? pantalla.y : 0;
  return t.filas.map((f) => {
    const info: InfoElemento = sinPosicion
      ? { role: f.rol, n: f.n, x: NaN, y: NaN, w: NaN, h: NaN }
      : {
          role: f.rol,
          n: f.n,
          x: Math.round((f.x - ox) * sx),
          y: Math.round((f.y - oy) * sy),
          w: Math.max(1, Math.round(f.w * sx)),
          h: Math.max(1, Math.round(f.h * sy)),
        };
    if (f.nombre) info.title = f.nombre;
    if (!f.seguro && f.valor) info.value = f.valor;
    if (!f.habilitado) info.enabled = false;
    if (f.capa) info.layer = f.capa;
    return info;
  });
}

/** Tabla para el parser (`#N` → la fila) con su id, y las líneas del prompt. */
export function publicarTablaNativa(
  t: TablaNativa,
  cuadro: { ancho: number; alto: number },
  pantalla?: GeometriaPantalla | null,
  espacio: "pixels" | "norm1000" = "pixels",
): { infos: InfoElemento[]; lineas: string[]; gramatica: TablaElementos } {
  const infos = infosDeTablaNativa(t, pantalla, cuadro);
  const porN: Record<number, InfoElemento> = {};
  for (const i of infos) if (i.n != null) porN[i.n] = { ...i };
  let lineas = lineasTabla(infos, cuadro, espacio);
  if (t.coordenadas === "ventana") lineas = lineas.map((l, i) => l.replace(/ @[^ ]*$/, ` (no screen position: use #${infos[i]?.n ?? ""})`));
  return { infos, lineas, gramatica: tablaDeElementos(porN, t.tabla) };
}
