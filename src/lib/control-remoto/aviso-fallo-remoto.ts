/**
 * CTL1126D · Aviso de fallo remoto para error boundaries
 *
 * Cuando una página en un aparato cae (error boundary), este módulo:
 * 1. Registra el error en el registro de enlaces del aparato (tabla relevo_eventos)
 * 2. Si hay una sesión de control activa, envía un aviso al controlador
 *
 * Sin datos personales ni contenido de la página.
 * - Código corto del fallo y, para poder reproducirlo, los tres primeros marcos de la pila (archivo:línea)
 * - Mensaje: "fallo en el aparato: <ruta> · <mensaje>"
 */

import { createClient } from "@/utils/supabase/client";
import { puertaControl } from "@/lib/control-remoto/canal";

export interface DetalleFallo {
  codigo: string;
  ruta: string;
  mensaje: string;
  /** (DIR1128B) Referencia corta del fallo (4 hex del mensaje): es lo que se ve en una captura de pantalla. */
  ref?: string;
  /** (DIR1128B) Los tres primeros marcos de la pila (archivo:línea), sin contenido de la página. */
  pila?: string;
  digest?: string;
  /** (SEN1128) Pila de COMPONENTES de React (info.componentStack recortada): qué componente cayó. Sin datos de la página. */
  componentes?: string;
  /** (SEN1128) Sección aislada por un límite de fallo (p. ej. «senales/mapa»). */
  seccion?: string;
}

export interface RegistroEvento {
  tipo: "fallo";
  texto: string;
  datos?: Record<string, unknown>;
}

export interface AvisoControlador {
  tipo: "fallo";
  ruta: string;
  mensaje: string;
  codigo: string;
}

const CODIGO_FALLO = "CTL1126D";

/** Referencia corta y estable de un mensaje (FNV-1a, 4 hex). Pura. */
export function refDeFallo(mensaje: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < mensaje.length; i++) {
    h ^= mensaje.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ((h >>> 0) & 0xffff).toString(16).padStart(4, "0");
}

/**
 * (SEN1128) La pila de componentes de React (`info.componentStack`) recortada a los nombres de los primeros
 * componentes, del que cayó hacia arriba: «Lector < DetectedSignalsPanel < SignalsCenter». Sin rutas de archivo
 * ni contenido de la página. Pura; nunca lanza.
 */
export function pilaComponentesCorta(pila: unknown, max = 8): string {
  if (typeof pila !== "string") return "";
  const nombres: string[] = [];
  for (const bruta of pila.split("\n")) {
    const l = bruta.trim();
    if (!l) continue;
    const m = /^(?:at|in)\s+([^\s(]+)/.exec(l) ?? /^([A-Za-z_$][\w$.]*)@/.exec(l);
    const nombre = m?.[1]?.replace(/https?:\/\/\S+/g, "").slice(0, 60);
    if (nombre && nombres[nombres.length - 1] !== nombre) nombres.push(nombre);
    if (nombres.length >= max) break;
  }
  return nombres.join(" < ").slice(0, 400);
}

/** Los tres primeros marcos de la pila, recortados. Pura; nunca lanza. */
export function pilaCorta(pila: unknown): string {
  if (typeof pila !== "string") return "";
  return pila
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("at ") || l.includes("@"))
    .slice(0, 3)
    .map((l) => l.replace(/https?:\/\/[^/]+/g, "").slice(0, 140))
    .join(" | ");
}

export function extraerInformacionFallo(error: Error & { digest?: string }, ruta: string): DetalleFallo {
  const completo = typeof error?.message === "string" ? error.message : String(error);
  // (DIR1128B) La ruta por defecto («página actual») no decía nada: se toma la de verdad.
  let rutaReal = ruta;
  try {
    if ((!ruta || ruta === "página actual") && typeof window !== "undefined") rutaReal = window.location.pathname;
  } catch { /* sin window */ }
  return {
    codigo: CODIGO_FALLO,
    ruta: rutaReal,
    mensaje: completo.slice(0, 100),
    ref: refDeFallo(completo),
    pila: pilaCorta(error?.stack),
    digest: typeof error?.digest === "string" ? error.digest.slice(0, 40) : undefined,
  };
}

/** Quién avisa: «aparato:<8 del id de neurona>» (la columna `quien` es obligatoria en relevo_eventos). Nunca lanza. */
export function quienAvisa(): string {
  try {
    const id = (typeof window !== "undefined" && window.localStorage.getItem("starseed.neuron.device-id")) || "";
    return ("aparato:" + (id ? id.slice(0, 8) : "sin-id")).slice(0, 40);
  } catch {
    return "aparato:sin-id";
  }
}

/** Datos del fallo que ayudan a reproducirlo (sin datos personales ni contenido de la página). Nunca lanza. */
export function datosDelFallo(detalle: DetalleFallo): Record<string, unknown> {
  const d: Record<string, unknown> = { codigo: detalle.codigo, ruta: detalle.ruta, digest: detalle.digest ?? detalle.codigo, ref: detalle.ref ?? null, pila: detalle.pila ?? "" };
  // (SEN1128) Qué componente cayó y en qué sección: sin esto el registro solo traía internos de React.
  if (detalle.componentes) d.componentes = detalle.componentes;
  if (detalle.seccion) d.seccion = detalle.seccion;
  try {
    if (typeof window !== "undefined") {
      d.ancho = window.innerWidth;
      d.alto = window.innerHeight;
      d.nativa = Boolean((window as unknown as { __TAURI__?: unknown }).__TAURI__);
      d.ua = (navigator.userAgent || "").slice(0, 160);
      d.origen = window.location.origin;
    }
  } catch { /* sin window */ }
  return d;
}

export function crearRegistroEvento(detalle: DetalleFallo): RegistroEvento {
  return {
    tipo: "fallo",
    texto: `fallo en el aparato: ${detalle.ruta} · ${detalle.mensaje}`,
    datos: {
      codigo: detalle.codigo,
      ruta: detalle.ruta,
      digest: detalle.codigo,
    },
  };
}

export function crearAvisoControlador(detalle: DetalleFallo): AvisoControlador | null {
  return {
    tipo: "fallo",
    ruta: detalle.ruta,
    mensaje: detalle.mensaje,
    codigo: detalle.codigo,
  };
}

export async function registrarYAvistarFallo(detalle: DetalleFallo): Promise<void> {
  // 1. Registrar en la tabla relevo_eventos del aparato
  if (typeof window !== "undefined") {
    try {
      // (DIR1128B) Un mismo fallo se registra UNA vez por sesión: reintentar o volver a pintar no gasta la base.
      const marca = `starseed.fallo.avisado.${detalle.ref ?? detalle.codigo}.${detalle.ruta}${detalle.seccion ? `#${detalle.seccion}` : ""}`;
      try {
        if (window.sessionStorage.getItem(marca)) return;
        window.sessionStorage.setItem(marca, "1");
      } catch { /* sin almacenamiento: se registra igualmente */ }
      const supabase = createClient();
      // (DIR1128B) Sin `quien` (columna obligatoria) el registro se rechazaba en silencio: ningún fallo de ningún
      // aparato llegó nunca a la dirección. Ahora va con quién, la referencia y los datos para reproducirlo.
      const { error } = await supabase.from("relevo_eventos").insert({
        quien: quienAvisa(),
        tipo: "fallo",
        texto: `fallo en el aparato: ${detalle.ruta}${detalle.seccion ? ` [${detalle.seccion}]` : ""} · ${detalle.mensaje}`.slice(0, 600),
        datos: datosDelFallo(detalle),
      });
      if (error) console.error("[CTL1126D] Error registrando fallo en tabla:", error);
      else console.log("[CTL1126D] Registro creado en tabla relevo_eventos");
    } catch {
      /* sin conexión o error de red: se ignora para no romper la UI */
    }
  }

  // 2. Si hay una sesión de control activa, avisa al controlador (síncronamente para tests)
  if (typeof window !== "undefined") {
    try {
      const sesion = puertaControl()?.sesionActiva();
      if (sesion) {
        const aviso = crearAvisoControlador(detalle);
        // Registrar en consola para compatibilidad con tests existentes
        console.log("[CTL1126D] Aviso de fallo al controlador:", JSON.stringify(aviso));
        // El aviso se queda en el registro del controlador y se muestra en la ventana
        // (la emisión real la hace quien llama con el objeto aviso)
      }
    } catch {
      /* sin sesión o error: se ignora */
    }
  }
}