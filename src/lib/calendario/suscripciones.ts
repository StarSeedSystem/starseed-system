/**
 * Gestión de suscripciones a calendarios externos (.ics por URL).
 * Funciones puras: sin red, sin React, solo lógica de negocio.
 */
import { leerIcs, type OpcionesLeerIcs } from "./ics";
import type { CalendarItem, CalendarLayer } from "@/contexts/calendar-context";

export type FrecuenciaRefresh = "manual" | "1h" | "6h" | "12h" | "24h";

export interface SuscripcionCalendario {
  id: string;
  nombre: string;
  url: string;
  color: string;
  frecuenciaRefresh: FrecuenciaRefresh;
  ultimaLectura?: string;
  error?: string;
  habilitada: boolean;
}

const LIMITE_TEXTO = 2 * 1024 * 1024;
const STORAGE_KEY = "starseed.calendario.suscripciones.v1";

const FRECUENCIA_A_MS: Record<FrecuenciaRefresh, number> = {
  manual: 0,
  "1h": 60 * 60 * 1000,
  "6h": 6 * 60 * 60 * 1000,
  "12h": 12 * 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
};

const COLORES_DISPONIBLES = [
  "#4285F4",
  "#ea4335",
  "#fbbc04",
  "#34a853",
  "#a78bfa",
  "#22c55e",
  "#f97316",
  "#ec4899",
  "#06b6d4",
  "#8b5cf6",
];

function generarId(): string {
  return `sub-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function colorAleatorio(): string {
  return COLORES_DISPONIBLES[Math.floor(Math.random() * COLORES_DISPONIBLES.length)];
}

export function cargarSuscripciones(): SuscripcionCalendario[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((s: unknown) => {
      const obj = s as Record<string, unknown>;
      return {
        id: String(obj.id ?? generarId()),
        nombre: String(obj.nombre ?? "Sin nombre"),
        url: String(obj.url ?? ""),
        color: String(obj.color ?? colorAleatorio()),
        frecuenciaRefresh: (obj.frecuenciaRefresh as FrecuenciaRefresh) ?? "manual",
        ultimaLectura: obj.ultimaLectura ? String(obj.ultimaLectura) : undefined,
        error: obj.error ? String(obj.error) : undefined,
        habilitada: Boolean(obj.habilitada ?? true),
      };
    });
  } catch {
    return [];
  }
}

export function guardarSuscripciones(suscripciones: SuscripcionCalendario[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(suscripciones));
  } catch {
    /* ignore: storage disabled or quota exceeded */
  }
}

export function agregarSuscripcion(
  nombre: string,
  url: string,
  opciones?: { color?: string; frecuenciaRefresh?: FrecuenciaRefresh }
): SuscripcionCalendario {
  const suscripcion: SuscripcionCalendario = {
    id: generarId(),
    nombre: nombre.trim() || "Calendario suscrito",
    url: url.trim(),
    color: opciones?.color ?? colorAleatorio(),
    frecuenciaRefresh: opciones?.frecuenciaRefresh ?? "manual",
    habilitada: true,
  };
  const actuales = cargarSuscripciones();
  guardarSuscripciones([...actuales, suscripcion]);
  return suscripcion;
}

export function actualizarSuscripcion(
  id: string,
  patch: Partial<Omit<SuscripcionCalendario, "id">>
): SuscripcionCalendario | null {
  const actuales = cargarSuscripciones();
  const idx = actuales.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  const actualizada = { ...actuales[idx], ...patch };
  actuales[idx] = actualizada;
  guardarSuscripciones(actuales);
  return actualizada;
}

export function eliminarSuscripcion(id: string): boolean {
  const actuales = cargarSuscripciones();
  const filtradas = actuales.filter((s) => s.id !== id);
  if (filtradas.length === actuales.length) return false;
  guardarSuscripciones(filtradas);
  return true;
}

export function alternarSuscripcion(id: string): SuscripcionCalendario | null {
  const actuales = cargarSuscripciones();
  const idx = actuales.findIndex((s) => s.id === id);
  if (idx === -1) return null;
  actuales[idx] = { ...actuales[idx], habilitada: !actuales[idx].habilitada, error: undefined };
  guardarSuscripciones(actuales);
  return actuales[idx];
}

export function necesitaRefresco(suscripcion: SuscripcionCalendario): boolean {
  if (!suscripcion.habilitada || suscripcion.frecuenciaRefresh === "manual") return false;
  if (!suscripcion.ultimaLectura) return true;
  const intervalo = FRECUENCIA_A_MS[suscripcion.frecuenciaRefresh];
  const ultima = new Date(suscripcion.ultimaLectura).getTime();
  return Date.now() - ultima >= intervalo;
}

export interface ResultadoLecturaSuscripcion {
  suscripcionId: string;
  items: CalendarItem[];
  error?: string;
  leidaEn: string;
}

function esUrlPrivadaOlocal(url: string): boolean {
  try {
    const u = new URL(url);
    const hostname = u.hostname.toLowerCase();
    if (hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1") return true;
    if (hostname.endsWith(".local") || hostname.endsWith(".internal")) return true;
    if (/^10\./.test(hostname) || /^192\.168\./.test(hostname) || /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return true;
    if (/^169\.254\./.test(hostname)) return true;
    if (/^fc00:/i.test(hostname) || /^fe80:/i.test(hostname)) return true;
    return false;
  } catch {
    return true;
  }
}

function normalizarUrlWebcal(url: string): string {
  if (url.startsWith("webcal://")) {
    return "https://" + url.slice("webcal://".length);
  }
  return url;
}

/**
 * Lee el .ics a través del servidor del OS: los calendarios de Google, Microsoft o Apple no dejan
 * que una página los lea directamente (CORS). Si ese servidor no contesta, se intenta directo.
 */
async function fetchIcsTexto(
  url: string,
  signal: AbortSignal
): Promise<{ texto: string; error?: string }> {
  const urlNormalizada = normalizarUrlWebcal(url);

  if (!urlNormalizada.startsWith("https://")) {
    return { texto: "", error: "Solo se permiten URLs https:// o webcal://" };
  }
  if (esUrlPrivadaOlocal(urlNormalizada)) {
    return { texto: "", error: "Direcciones privadas o locales no permitidas" };
  }

  try {
    let response = await fetch(`/api/calendario/suscripcion?url=${encodeURIComponent(urlNormalizada)}`, { signal }).catch(
      (err) => {
        if (signal.aborted) throw err;
        return null;
      },
    );
    if (!response || response.status === 404) {
      response = await fetch(urlNormalizada, { signal, headers: { Accept: "text/calendar, text/plain, */*" } });
    }
    if (!response.ok) {
      const cuerpo = (await response.json().catch(() => null)) as { error?: string } | null;
      return { texto: "", error: cuerpo?.error ?? `El calendario respondió con el error ${response.status}` };
    }
    const texto = await response.text();
    if (texto.length > LIMITE_TEXTO) return { texto: "", error: "Archivo supera el límite de 2 MB" };
    return { texto };
  } catch {
    if (signal.aborted) return { texto: "", error: "Tiempo de espera agotado" };
    return { texto: "", error: "No se pudo leer el calendario. Revisa la dirección y la conexión." };
  }
}

export async function leerSuscripcion(
  suscripcion: SuscripcionCalendario,
  opciones?: OpcionesLeerIcs
): Promise<ResultadoLecturaSuscripcion> {
  const leidaEn = new Date().toISOString();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15_000);

  try {
    const { texto, error: fetchError } = await fetchIcsTexto(suscripcion.url, controller.signal);
    clearTimeout(timeoutId);

    if (fetchError) {
      return { suscripcionId: suscripcion.id, items: [], error: fetchError, leidaEn };
    }

    if (!/BEGIN:VCALENDAR/i.test(texto)) {
      return { suscripcionId: suscripcion.id, items: [], error: "Esa dirección no devuelve un calendario .ics", leidaEn };
    }

    const itemsBase = leerIcs(texto, opciones);

    const itemsConOrigen: CalendarItem[] = itemsBase.map((item) => ({
      ...item,
      layer: "externa" as CalendarLayer,
      visibility: "privado" as const,
      // Dos suscripciones pueden traer el mismo evento: el id lleva la suya delante.
      id: `${suscripcion.id}:${item.id}`,
      sourceRef: suscripcion.id,
      suscripcionId: suscripcion.id,
      color: suscripcion.color,
      tags: [...(item.tags ?? []), "externo", suscripcion.nombre],
    }));

    return { suscripcionId: suscripcion.id, items: itemsConOrigen, leidaEn };
  } catch (err) {
    clearTimeout(timeoutId);
    return {
      suscripcionId: suscripcion.id,
      items: [],
      error: err instanceof Error ? err.message : "Error al procesar la suscripción",
      leidaEn,
    };
  }
}

export async function leerTodasLasSuscripciones(
  opciones?: { soloVencidas?: boolean; ventana?: OpcionesLeerIcs }
): Promise<ResultadoLecturaSuscripcion[]> {
  const suscripciones = cargarSuscripciones().filter(
    (s) => s.habilitada && (!opciones?.soloVencidas || necesitaRefresco(s))
  );
  const resultados = await Promise.all(
    suscripciones.map((s) => leerSuscripcion(s, opciones?.ventana))
  );

  for (const resultado of resultados) {
    const sub = suscripciones.find((s) => s.id === resultado.suscripcionId);
    if (sub) {
      actualizarSuscripcion(sub.id, {
        ultimaLectura: resultado.leidaEn,
        error: resultado.error,
      });
    }
  }

  return resultados;
}

export function obtenerItemsExternos(
  resultados: ResultadoLecturaSuscripcion[]
): CalendarItem[] {
  return resultados.flatMap((r) => r.items);
}
