/*
 * permisos-inicio-ejecutor — pide cada permiso del asistente al sistema (PER1108A, 2026-11-08).
 * Contrato: architecture/red-sin-dependencias.md §4. Reutiliza lo que ya existía, sin duplicarlo:
 *  · Bluetooth: `ble_activar` / `ble_estado` / `ble_pedir_permiso` (bluetooth-directo-estado.ts);
 *  · Wi-Fi directo: `enlace_wifi_permiso` («Dispositivos cercanos» en Android, «Ubicación» en macOS);
 *  · micrófono y cámara en macOS: `getUserMedia` (el sistema pregunta con los textos de Info.plist; es
 *    lo que ya hace permiso-medios.ts); en Android, Kotlin (`permisos_inicio_pedir`);
 *  · notificaciones: el plugin de Tauri o la API web.
 * Todo se INYECTA (`DepsEjecutor`) para probarlo sin la app. Nunca lanza: siempre devuelve un resultado.
 * Un permiso pendiente en el sistema (el aviso sigue en pantalla) se espera con tope; pasado el tope se
 * da por «omitido» (no se insiste: la persona lo contesta cuando quiera y se ve en Ajustes).
 */

import type { EstadosSistema, IdPermiso, ResultadoPermiso, SistemaAsistente } from "./permisos-inicio";
import { normalizarEncendido } from "@/lib/neurons/encendido";
import { normalizarEmitir, telefonoPara } from "@/lib/malla/internet-gratuito/emitir";
import { normalizarEstados, type AccionPermiso, type EstadoSistema } from "./permisos-registro";

export interface DepsEjecutor {
  /** Llama a un comando de la app. */
  llamar<T = unknown>(comando: string, args?: Record<string, unknown>): Promise<{ ok: boolean; valor?: T; motivo?: string }>;
  /** `navigator.mediaDevices.getUserMedia` (null si no existe). */
  pedirMedio: ((tipo: "audio" | "video") => Promise<"ok" | "denegado" | "no-hay">) | null;
  /** Notificaciones: "granted" | "denied" | "default" | null (no hay API). */
  pedirNotificaciones: (() => Promise<string | null>) | null;
  /** (PER1111S) Notificaciones ya concedidas, SIN preguntar (plugin de Tauri); null si no se puede saber. */
  notificacionesConcedidas?: (() => Promise<boolean | null>) | null;
  /** (INT1222-V) Enseña los términos del internet gratuito si faltan. `false` = la persona no los acepta ahora. */
  aceptarGratuito?: (() => Promise<boolean>) | null;
  /** (PIN1224A) Cuándo volvió la persona a la ventana tras irse a Ajustes con ESTA petición; null si no se fue o sigue fuera. */
  vuelta?: (() => number | null) | null;
  /** (PIN1224A) La persona omitió esta petición: se deja de esperar. */
  cancelada?: (() => boolean) | null;
  dormir(ms: number): Promise<void>;
  ahora(): number;
}

export interface OpcionesEspera {
  intervaloMs: number;
  topeMs: number;
  /** En una pantalla de Ajustes: al volver sin concederlo se espera esto y se sigue con el siguiente. */
  trasVolverMs?: number;
}

/** Repite `leer` hasta que `listo` lo dé por bueno o se acabe el tope. Devuelve la última lectura. Pura (con deps). */
export async function esperarHasta<T>(
  leer: () => Promise<T>,
  listo: (x: T) => boolean,
  deps: Pick<DepsEjecutor, "dormir" | "ahora" | "vuelta" | "cancelada">,
  op: OpcionesEspera,
): Promise<{ valor: T; agotado: boolean }> {
  const fin = deps.ahora() + op.topeMs;
  let valor = await leer();
  while (!listo(valor)) {
    if (deps.ahora() >= fin || deps.cancelada?.()) return { valor, agotado: true };
    const vuelta = op.trasVolverMs === undefined ? null : deps.vuelta?.() ?? null;
    if (vuelta !== null && deps.ahora() - vuelta >= op.trasVolverMs!) return { valor, agotado: true };
    await deps.dormir(op.intervaloMs);
    valor = await leer();
  }
  return { valor, agotado: false };
}

const ESPERA_AVISO: OpcionesEspera = { intervaloMs: 1_000, topeMs: 90_000 };
const ESPERA_AJUSTES: OpcionesEspera = { intervaloMs: 2_000, topeMs: 120_000, trasVolverMs: 6_000 };

/* ── Bluetooth (macOS) ── */

/** Del estado del Bluetooth directo al resultado del permiso. Pura. */
export function resultadoBluetooth(radio: string | null | undefined): ResultadoPermiso | "esperar" {
  switch (radio) {
    case "encendida":
    case "apagada":
      // «apagada»: el permiso está dado; solo el interruptor del Bluetooth (o el de StarSeed) está apagado.
      return "concedido";
    case "sin-permiso":
      return "denegado";
    case "no-disponible":
      return "no-disponible";
    default:
      return "esperar";
  }
}

async function radioBle(d: DepsEjecutor): Promise<string | null> {
  const r = await d.llamar<{ radio?: unknown }>("ble_estado");
  return r.ok && r.valor && typeof r.valor.radio === "string" ? r.valor.radio : null;
}

async function pedirBluetooth(d: DepsEjecutor): Promise<ResultadoPermiso> {
  // Arrancar los gestores de CoreBluetooth es lo que hace que macOS pregunte (con el Info.plist ya sellado).
  await d.llamar("ble_activar", { activo: true });
  const { valor, agotado } = await esperarHasta(() => radioBle(d), (r) => resultadoBluetooth(r) !== "esperar", d, ESPERA_AVISO);
  if (agotado) return "omitido";
  const r = resultadoBluetooth(valor);
  return r === "esperar" ? "omitido" : r;
}

/* ── Android: «Dispositivos cercanos» (Bluetooth + Wi-Fi directo), de uno en uno ── */

async function pedirCercanos(d: DepsEjecutor): Promise<ResultadoPermiso> {
  await d.llamar("ble_pedir_permiso");
  const ble = await esperarHasta(() => radioBle(d), (r) => r !== "sin-permiso" && r !== null && r !== "arrancando", d, ESPERA_AVISO);
  if (ble.agotado) return "omitido";
  if (ble.valor === "no-disponible") return "no-disponible";
  // Después, y no a la vez: el permiso de la red Wi-Fi directa (en Android 13+ es el MISMO «Dispositivos cercanos»).
  await d.llamar("enlace_wifi_permiso");
  return "concedido";
}

/* ── Android: llamadas sobre el bloqueo (LLA1108D) ── */

/**
 * De las capacidades de las llamadas nativas al resultado del permiso de «pantalla completa». Android 14+ lo
 * trata como ajuste especial («Notificaciones a pantalla completa»); antes, o en un aparato sin él, no hace falta. Pura.
 */
export function resultadoLlamadas(capacidades: unknown): ResultadoPermiso | "esperar" {
  if (!capacidades || typeof capacidades !== "object") return "no-disponible";
  const c = capacidades as { nativa?: unknown; pantalla_completa?: unknown };
  if (c.nativa !== true) return "no-disponible";
  if (c.pantalla_completa === "concedido" || c.pantalla_completa === "no-aplica") return "concedido";
  return "esperar";
}

async function pedirLlamadas(d: DepsEjecutor): Promise<ResultadoPermiso> {
  const leer = async (): Promise<unknown> => {
    const r = await d.llamar("llamada_nativa_capacidades");
    return r.ok ? r.valor : null;
  };
  const primera = resultadoLlamadas(await leer());
  if (primera !== "esperar") return primera;
  // Abre la pantalla de Ajustes de ese permiso; se espera a que la persona vuelva con él concedido.
  await d.llamar("llamada_nativa_permiso");
  const { valor, agotado } = await esperarHasta(leer, (c) => resultadoLlamadas(c) !== "esperar", d, ESPERA_AJUSTES);
  if (agotado) return "omitido";
  const r = resultadoLlamadas(valor);
  return r === "esperar" ? "omitido" : r;
}

/* ── (PRM1221C) Diagnóstico de la lista de permisos en Android, en enlaces.log ── */

const PERMISOS_DIAGNOSTICO: IdPermiso[] = ["llamadas", "no-molestar", "todos-archivos", "accesibilidad", "cercanos", "compartir-wifi"];
const TEXTO_DIAGNOSTICO = /[^A-Za-z0-9 ._:,=+\-«»áéíóúñÁÉÍÓÚÑ]/g;

/**
 * Una línea para enlaces.log con lo que la lista leyó y de dónde: lo que dijo el servicio nativo (`nativo`), lo que
 * dijeron las llamadas nativas y lo que quedó. Sin datos personales; el motivo se recorta. Pura.
 */
export function lineaDiagnosticoPermisos(nativo: EstadosSistema, llamadasOk: boolean, llamadas: unknown, final: EstadosSistema): string {
  const c = (llamadas && typeof llamadas === "object" ? llamadas : {}) as { nativa?: unknown; pantalla_completa?: unknown; motivo?: unknown };
  const corto = (v: unknown) => String(v ?? "").replace(TEXTO_DIAGNOSTICO, "").slice(0, 80);
  const llam = llamadasOk
    ? `ok nativa=${c.nativa === true} pantalla_completa=${corto(c.pantalla_completa) || "-"} motivo=${corto(c.motivo) || "-"}`
    : `fallo ${corto(llamadas) || "-"}`;
  const est = (e: EstadosSistema) => PERMISOS_DIAGNOSTICO.map((id) => `${id}=${e[id] ?? "-"}`).join(",");
  return `permisos-diag android servicio[${est(nativo)}] llamada_nativa_capacidades[${llam}] lista[${est(final)}]`;
}

/** La misma lectura en corto (≤ 200 caracteres) para el registro del enlace, que el espejo lleva a la Mac. Pura. */
export function lineaDiagnosticoPermisosCorta(nativo: EstadosSistema, llamadasOk: boolean, llamadas: unknown, final: EstadosSistema): string {
  const c = (llamadas && typeof llamadas === "object" ? llamadas : {}) as { nativa?: unknown; pantalla_completa?: unknown };
  const corto: Record<string, string> = { concedido: "si", "no-concedido": "no", denegado: "neg", "no-aplica": "na", "sin-preguntar": "sp" };
  const e = (x: EstadosSistema) => ["llamadas", "no-molestar", "todos-archivos", "accesibilidad", "compartir-wifi"].map((id) => corto[x[id as IdPermiso] ?? ""] ?? (x[id as IdPermiso] ? "?" : "-")).join("/");
  const pc = String(c.pantalla_completa ?? "-").replace(TEXTO_DIAGNOSTICO, "").slice(0, 12);
  const lln = llamadasOk ? `ok,nativa=${c.nativa === true ? 1 : 0},pc=${pc}` : "fallo";
  return `permisos-diag ll/nm/ta/ac/bt servicio=${e(nativo)} lista=${e(final)} llamadas_nativas=${lln}`;
}

const DIAGNOSTICO_CADA_MS = 60_000;
let ultimoDiagnostico: { t: number; linea: string } | null = null;

/** Anota la línea como mucho una vez por minuto (o al cambiar). Nunca lanza ni espera. */
function anotarDiagnosticoPermisos(d: DepsEjecutor, linea: string, corta: string): void {
  try {
    const t = d.ahora();
    if (ultimoDiagnostico && ultimoDiagnostico.linea === linea && t - ultimoDiagnostico.t < DIAGNOSTICO_CADA_MS) return;
    ultimoDiagnostico = { t, linea };
    void Promise.resolve(d.llamar("ble_registro_anexar", { lineas: [linea] })).catch(() => undefined);
    // (PRM1221D) La línea de arriba se queda en el aparato; esta va al registro del enlace, que el espejo lleva a la Mac.
    if (typeof window !== "undefined") {
      void import("@/lib/llamadas/voz-datos/diagnostico").then((m) => m.anotarLlamada("web-version", null, corta)).catch(() => undefined);
    }
  } catch {
    /* sin reloj o sin registro no pasa nada: la lista sigue */
  }
}

/** Solo pruebas. */
export function _reiniciarDiagnosticoPermisos(): void {
  ultimoDiagnostico = null;
}

/* ── macOS: Ubicación (nombres de Wi-Fi) ── */

export function resultadoUbicacion(permiso: unknown): ResultadoPermiso | "esperar" {
  if (permiso === "concedido") return "concedido";
  if (permiso === "denegado") return "denegado";
  if (permiso === "no-aplica") return "no-disponible";
  return "esperar";
}

async function pedirUbicacionWifi(d: DepsEjecutor): Promise<ResultadoPermiso> {
  const leer = async (): Promise<unknown> => {
    const r = await d.llamar<{ permiso?: unknown }>("enlace_wifi_permiso");
    return r.ok && r.valor ? r.valor.permiso : null;
  };
  const { valor, agotado } = await esperarHasta(leer, (p) => resultadoUbicacion(p) !== "esperar", d, ESPERA_AVISO);
  if (agotado) return "omitido";
  const r = resultadoUbicacion(valor);
  return r === "esperar" ? "omitido" : r;
}

/* ── Android: ubicación del mapa (PIN1224A: también desde la lista) ── */

/** Lo que dice `ubicacion_estado` tras preguntar. La aproximada también vale (el mapa lo dice). Pura. */
export function resultadoUbicacionMapa(estado: unknown): ResultadoPermiso {
  const p = estado && typeof estado === "object" ? (estado as { permiso?: unknown }).permiso : null;
  if (p === "concedido" || p === "aproximado") return "concedido";
  if (p === "denegado" || p === "restringido") return "denegado";
  return p === "no-disponible" ? "no-disponible" : "omitido";
}

async function pedirUbicacionMapa(d: DepsEjecutor): Promise<ResultadoPermiso> {
  // Solo interesa el permiso: que haya o no una posición en este momento da igual.
  if (!(await d.llamar("ubicacion_ahora", { pedir: true })).ok) return "no-disponible";
  const r = await d.llamar("ubicacion_estado");
  return r.ok ? resultadoUbicacionMapa(r.valor) : "omitido";
}

/* ── macOS: red local ── */

/**
 * macOS pregunta por la red local la primera vez que algo envía a la red (el faro del guardián ya lo hace al
 * arrancar). Aquí solo se fuerza una medición y se lee lo que dice la antena de la red local. Pura.
 */
export function resultadoRedLocal(antenas: unknown): ResultadoPermiso {
  const lista = antenas && typeof antenas === "object" ? (antenas as { antenas?: unknown }).antenas : null;
  if (!Array.isArray(lista)) return "omitido";
  const wifi = lista.find((a) => a && typeof a === "object" && /wi-?fi|faro|red/i.test(String((a as { id?: unknown }).id ?? "")));
  const estado = wifi ? String((wifi as { estado?: unknown }).estado ?? "") : "";
  if (estado === "sin-permiso") return "denegado";
  if (estado === "viva" || estado === "detectada") return "concedido";
  return "omitido";
}

/**
 * (PRM1220B) Android: el servicio de accesibilidad está encendido si `control_capacidades` no lo da por faltante.
 * Sin la lista `falta` (app anterior o respuesta rara) no se dice nada. Pura.
 */
export function estadoAccesibilidadAndroid(capacidades: unknown): EstadoSistema | null {
  const falta = capacidades && typeof capacidades === "object" ? (capacidades as { falta?: unknown }).falta : null;
  if (!Array.isArray(falta)) return null;
  return falta.includes("servicio-accesibilidad") ? "no-concedido" : "concedido";
}

async function pedirRedLocal(d: DepsEjecutor): Promise<ResultadoPermiso> {
  const r = await d.llamar("antenas_medir");
  return r.ok ? resultadoRedLocal(r.valor) : "omitido";
}

/* ── Medios, notificaciones ── */

async function pedirMedio(d: DepsEjecutor, tipo: "audio" | "video"): Promise<ResultadoPermiso> {
  if (!d.pedirMedio) return "no-disponible";
  try {
    const r = await d.pedirMedio(tipo);
    return r === "ok" ? "concedido" : r === "denegado" ? "denegado" : "no-disponible";
  } catch {
    return "denegado";
  }
}

async function pedirNotificaciones(d: DepsEjecutor): Promise<ResultadoPermiso> {
  if (!d.pedirNotificaciones) return "no-disponible";
  try {
    const r = await d.pedirNotificaciones();
    return r === "granted" ? "concedido" : r === "denied" ? "denegado" : r === null ? "no-disponible" : "omitido";
  } catch {
    return "denegado";
  }
}

/* ── Android por Kotlin ── */

interface EstadoInicio {
  puente_android?: boolean;
  microfono?: boolean;
  camara?: boolean;
  notificaciones?: boolean;
  instalar_apps?: boolean;
  bateria_exenta?: boolean;
}

const CAMPO_ANDROID: Partial<Record<IdPermiso, keyof EstadoInicio>> = {
  microfono: "microfono",
  camara: "camara",
  notificaciones: "notificaciones",
  instalar: "instalar_apps",
  bateria: "bateria_exenta",
};

async function pedirPorKotlin(d: DepsEjecutor, id: IdPermiso): Promise<ResultadoPermiso> {
  const campo = CAMPO_ANDROID[id];
  if (!campo) return "no-disponible";
  const leer = async (): Promise<boolean> => {
    const r = await d.llamar<EstadoInicio>("permisos_inicio_estado");
    return !!(r.ok && r.valor && r.valor[campo]);
  };
  if (await leer()) return "concedido";
  const p = await d.llamar("permisos_inicio_pedir", { permiso: id });
  if (!p.ok) return "no-disponible";
  // Dos ajustes (instalar, batería) abren una pantalla de Ajustes: se espera más.
  const op = id === "instalar" || id === "bateria" ? ESPERA_AJUSTES : ESPERA_AVISO;
  const { valor, agotado } = await esperarHasta(leer, (ok) => ok, d, op);
  return valor ? "concedido" : agotado ? "omitido" : "denegado";
}

/* ══════════════════ (PER1111S) Estado real, avisos del sistema y pantallas de Ajustes ══════════════════ */

export interface LecturaSistema {
  plataforma: string | null;
  /** Linux: «x11» | «wayland». */
  sesion: string | null;
  estados: EstadosSistema;
}

/** (INT1222-V) ¿Sabe esta app de Android abrir «Anclaje de Bluetooth»? Lo dice la lista de pantallas de `permisos_sistema_estado`. Pura. */
export const sabeCompartirWifi = (paneles: unknown): boolean => sabeAbrir(paneles, "compartir-wifi");
const sabeAbrir = (paneles: unknown, id: IdPermiso): boolean => Array.isArray(paneles) && paneles.includes(id);

/** (PIN1224A) Pantallas de Android que solo abre una app nueva: con una anterior no hay nada que pedir. */
const PANELES_NUEVOS_ANDROID: readonly IdPermiso[] = ["compartir-wifi", "datos-segundo-plano", "sin-pausa", "alarmas"];

/** (PIN1224A) «Preparar este Linux» como permiso. Una app anterior no lo mide: no hay nada que pedir. Pura. */
export function estadoPrepararLinux(linux: unknown): EstadoSistema {
  const p = linux && typeof linux === "object" ? (linux as { preparado?: unknown }).preparado : null;
  return p === true ? "concedido" : p === false ? "no-concedido" : "no-aplica";
}

/**
 * Lee el estado REAL de todo lo que este sistema deja leer, sin abrir ningún aviso. Lo que no se puede leer no
 * aparece (la lista lo dice). Una app anterior a PER1111S no tiene `permisos_sistema_estado`: se lee lo de siempre.
 * Nunca lanza.
 */
export async function leerEstadosSistema(sistema: SistemaAsistente | null, d: DepsEjecutor): Promise<LecturaSistema> {
  const out: LecturaSistema = { plataforma: null, sesion: null, estados: {} };
  let paneles: unknown = null;
  let linux: unknown = null;
  try {
    const r = await d.llamar<{ plataforma?: unknown; sesion?: unknown; estados?: unknown; paneles?: unknown; linux?: unknown }>("permisos_sistema_estado");
    if (r.ok && r.valor) {
      paneles = r.valor.paneles;
      linux = r.valor.linux;
      out.estados = normalizarEstados(r.valor.estados);
      if (typeof r.valor.plataforma === "string") out.plataforma = r.valor.plataforma;
      if (typeof r.valor.sesion === "string" && r.valor.sesion) out.sesion = r.valor.sesion;
    }
  } catch {
    /* sin el comando: se sigue con lo demás */
  }
  const nativos: EstadosSistema = { ...out.estados };
  const poner = (id: IdPermiso, e: EstadoSistema | null) => {
    if (e && !out.estados[id]) out.estados[id] = e;
  };
  // (PIN1224A) Una app que sabe pedir la VPN de todo el aparato: se le pide a ella. Si no, la lista solo acompaña.
  if (sabeAbrir(paneles, "vpn")) poner("vpn", "no-concedido");
  try {
    if (sistema === "android") {
      const radio = await radioBle(d);
      poner("cercanos", radio === "sin-permiso" ? "no-concedido" : radio === "encendida" || radio === "apagada" ? "concedido" : null);
      const c = await d.llamar("llamada_nativa_capacidades");
      const l = c.ok ? resultadoLlamadas(c.valor) : null;
      // (PRM1221C) Si el servicio ya midió la pantalla completa (`servicio.json`), manda eso; esto completa un APK viejo.
      poner("llamadas", l === "concedido" ? "concedido" : l === "no-disponible" ? "no-aplica" : l === "esperar" ? "no-concedido" : null);
      // (PRM1220B) El servicio de accesibilidad (control entre neuronas) ya lo mide el control: se lee de ahí.
      const cc = await d.llamar<{ falta?: unknown }>("control_capacidades");
      poner("accesibilidad", cc.ok ? estadoAccesibilidadAndroid(cc.valor) : null);
      // (INT1222-V) Una app anterior no sabe abrir «Anclaje de Bluetooth» ni las de PIN1224A: no hay nada que pedir.
      for (const id of PANELES_NUEVOS_ANDROID) if (!sabeAbrir(paneles, id)) poner(id, "no-aplica");
      const vl = c.ok ? c.valor : c.motivo;
      anotarDiagnosticoPermisos(d, lineaDiagnosticoPermisos(nativos, c.ok, vl, out.estados), lineaDiagnosticoPermisosCorta(nativos, c.ok, vl, out.estados));
    }
    if (sistema === "macos") {
      // (PRM1220B) macOS no deja leer «Red local»: se deduce de la antena Wi-Fi local del guardián, sin medir.
      const a = await d.llamar("antenas_estado");
      const rl = a.ok ? resultadoRedLocal(a.valor) : "omitido";
      poner("red-local", rl === "concedido" ? "concedido" : rl === "denegado" ? "denegado" : null);
    }
    if (sistema && sistema !== "android") {
      const f = await d.llamar<{ arranque_con_sistema?: unknown }>("fondo_estado");
      const a = f.ok && f.valor ? f.valor.arranque_con_sistema : null;
      poner("arranque", a === true ? "concedido" : a === false ? "no-concedido" : null);
    }
    if (sistema === "macos" || sistema === "linux-x11" || sistema === "linux-wayland") {
      const en = await d.llamar("encendido_estado");
      poner("encendido", estadoEncendidoPermiso(en.ok ? en.valor : null));
    }
    if (sistema === "linux-x11" || sistema === "linux-wayland") {
      poner("preparar-linux", estadoPrepararLinux(linux));
      const w = await d.llamar("wifi_gratis_estado", { detalle: false });
      poner("emitir-wifi", estadoEmitirPermiso(w.ok ? w.valor : null));
    }
    if (sistema === "macos" && d.notificacionesConcedidas) {
      const n = await d.notificacionesConcedidas();
      poner("notificaciones", n === true ? "concedido" : n === false ? "no-concedido" : null);
    }
  } catch {
    /* lo que falle queda «sin dato» */
  }
  return out;
}

/** Espera a que el sistema dé `id` por concedido (la persona lo activa en Ajustes y vuelve). Pura (con deps). */
async function esperarConcedido(id: IdPermiso, sistema: SistemaAsistente, d: DepsEjecutor, op: OpcionesEspera = ESPERA_AJUSTES): Promise<ResultadoPermiso> {
  const { valor, agotado } = await esperarHasta(
    async () => (await leerEstadosSistema(sistema, d)).estados[id],
    (e) => e === "concedido" || e === "no-aplica",
    d,
    op,
  );
  if (valor === "concedido" || valor === "no-aplica") return "concedido";
  return agotado ? "omitido" : "denegado";
}

/** La pantalla de Android que abre cada permiso (`panel:<id>` en Kotlin). */
export function panelAndroid(id: IdPermiso): string {
  switch (id) {
    case "accesibilidad":
    case "superposicion":
    case "no-molestar":
    case "escribir-ajustes":
    case "todos-archivos":
    case "notificaciones":
    case "bateria":
    case "compartir-wifi":
    case "vpn":
    case "datos-segundo-plano":
    case "sin-pausa":
    case "alarmas":
      return id;
    default:
      return "app";
  }
}

const MEDIOS_CON_AJUSTES: Partial<Record<IdPermiso, string>> = { microfono: "microfono", camara: "camara", pantalla: "pantalla" };

/** Abre la pantalla EXACTA de Ajustes del permiso y espera a que la persona lo active. Nunca lanza. */
async function abrirAjustesYEsperar(id: IdPermiso, sistema: SistemaAsistente, d: DepsEjecutor): Promise<ResultadoPermiso> {
  if (sistema === "android" && (id === "instalar" || id === "bateria")) return pedirPorKotlin(d, id);
  if (sistema === "android" && id === "llamadas") return pedirLlamadas(d);
  const panel = sistema === "android" ? panelAndroid(id) : id;
  let abierto = (await d.llamar("permisos_sistema_abrir", { id: panel })).ok;
  // App anterior a PER1111S: micrófono, cámara y pantalla ya tenían su camino.
  if (!abierto && MEDIOS_CON_AJUSTES[id]) abierto = (await d.llamar("medios_abrir_ajustes", { tipo: MEDIOS_CON_AJUSTES[id] })).ok;
  if (!abierto) return "no-disponible";
  return esperarConcedido(id, sistema, d);
}

/** macOS: el aviso del PROPIO sistema (Accesibilidad, Grabación de pantalla, Monitorización de entrada). */
async function pedirAvisoMacos(id: IdPermiso, d: DepsEjecutor): Promise<ResultadoPermiso> {
  const r = await d.llamar<boolean>("permisos_sistema_pedir", { id });
  if (!r.ok) {
    // Sin el comando (app anterior): se abre directamente su pantalla de Ajustes.
    return abrirAjustesYEsperar(id, "macos", d);
  }
  if (r.valor === true) return "concedido";
  // El aviso de macOS lleva a Ajustes; se espera a que la persona lo active y vuelva.
  return esperarConcedido(id, "macos", d);
}

/** Escritorio: abrir al iniciar sesión (el interruptor de la propia app; el sistema lo enseña en sus ajustes). */
async function pedirArranque(sistema: SistemaAsistente, d: DepsEjecutor): Promise<ResultadoPermiso> {
  const r = await d.llamar<{ arranque_con_sistema?: unknown }>("fondo_arranque", { activo: true });
  if (!r.ok) return "no-disponible";
  if (r.valor && r.valor.arranque_con_sistema === true) return "concedido";
  return esperarConcedido("arranque", sistema, d, ESPERA_AVISO);
}

/** (ENC1222A) Lo que mide `encendido.rs`, como permiso. Una app anterior o un portátil: aquí no hay nada que pedir. Pura. */
export function estadoEncendidoPermiso(valor: unknown): EstadoSistema {
  const e = normalizarEncendido(valor);
  if (!e || !e.automatico) return "no-aplica";
  return e.activo ? "concedido" : "no-concedido";
}

/** El diálogo de administrador del sistema es el permiso; cerrarlo cuenta como «ahora no». */
async function pedirEncendido(d: DepsEjecutor): Promise<ResultadoPermiso> {
  const r = await d.llamar<boolean>("encendido_fijar", { activo: true });
  if (!r.ok) return "no-disponible";
  return r.valor === true ? "concedido" : "omitido";
}

/** (INT1222-V) Lo que mide `wifi_gratis.rs`, como permiso. Sin antena o con una app anterior no hay nada que pedir. Pura. */
export function estadoEmitirPermiso(valor: unknown): EstadoSistema {
  const e = normalizarEmitir(valor);
  if (!e || (!e.antena && !e.activo)) return "no-aplica";
  return e.activo ? "concedido" : "no-concedido";
}

/** Primero los términos (se comparte la conexión con otras personas) y después la contraseña de administrador. */
async function pedirEmitirWifi(d: DepsEjecutor): Promise<ResultadoPermiso> {
  if (!d.aceptarGratuito || !(await d.aceptarGratuito())) return "omitido";
  const e = await d.llamar("wifi_gratis_estado", { detalle: true });
  const r = await d.llamar<boolean>("wifi_gratis_fijar", { activo: true, telefono: telefonoPara(normalizarEmitir(e.ok ? e.valor : null)?.detalle ?? null) });
  if (!r.ok) return "no-disponible";
  return r.valor === true ? "concedido" : "omitido";
}

/** (PIN1224A) El guion que la app lleva dentro, con el diálogo de administrador del sistema. */
async function pedirPrepararLinux(d: DepsEjecutor): Promise<ResultadoPermiso> {
  const r = await d.llamar<boolean>("permisos_sistema_pedir", { id: "preparar-linux" });
  if (!r.ok) return "no-disponible";
  return r.valor === true ? "concedido" : "omitido";
}

/**
 * Pide UN permiso al sistema y espera su respuesta. `accion` es la que enseña la lista (del registro): con
 * «abrir-ajustes» se abre la pantalla de Ajustes en vez de preguntar. Nunca lanza.
 */
export async function pedirPermisoInicio(
  id: IdPermiso,
  sistema: SistemaAsistente,
  d: DepsEjecutor,
  accion: AccionPermiso = "pedir",
): Promise<ResultadoPermiso> {
  try {
    if (accion === "abrir-ajustes") return await abrirAjustesYEsperar(id, sistema, d);
    if (id === "arranque" && sistema !== "android") return await pedirArranque(sistema, d);
    if (id === "encendido") return await pedirEncendido(d);
    if (id === "emitir-wifi") return await pedirEmitirWifi(d);
    if (id === "preparar-linux") return await pedirPrepararLinux(d);
    if (sistema === "windows" && (id === "microfono" || id === "camara")) return await pedirMedio(d, id === "microfono" ? "audio" : "video");
    if (sistema === "macos" && (id === "accesibilidad" || id === "pantalla" || id === "monitor-entrada")) return await pedirAvisoMacos(id, d);
    if (sistema !== "macos" && sistema !== "android") return "no-disponible";
    if (sistema === "android") {
      if (id === "cercanos") return await pedirCercanos(d);
      if (id === "llamadas") return await pedirLlamadas(d);
      if (id === "ubicacion") return await pedirUbicacionMapa(d);
      return await pedirPorKotlin(d, id);
    }
    switch (id) {
      case "bluetooth":
        return await pedirBluetooth(d);
      case "red-local":
        return await pedirRedLocal(d);
      case "notificaciones":
        return await pedirNotificaciones(d);
      case "microfono":
        return await pedirMedio(d, "audio");
      case "camara":
        return await pedirMedio(d, "video");
      case "ubicacion-wifi":
        return await pedirUbicacionWifi(d);
      default:
        return "no-disponible";
    }
  } catch {
    return "omitido";
  }
}
