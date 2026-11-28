/**
 * sesiones-apps — Sesiones de otras apps (Audiomorphic, Omnifrecuencias, apps externas) por aparato (2026-11-27).
 * ═════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Reconoce qué aparato(s) activos están usando cada app externa o del ecosistema, muestra su identidad
 * única (@idUnico, color, estado de sincronización y neurona asociada) y expone las opciones de las
 * neuronas disponibles para dirigir o sincronizar esa sesión.
 *
 * Puro en sus cálculos (sin red ni DOM), con lectura defensiva SSR-safe del entorno local.
 */

import {
  aparatosDe,
  colorAparatoDe,
  estadoSyncAparato,
  idUnicoPorDefecto,
  type EstadoSyncAparato,
} from "@/lib/neurons/aparatos-de-neurona";
import { normalizarEquipo } from "@/lib/neurons/aparato-registro";
import { sonAparatosDistintos, type AparatoVivo } from "@/lib/neurons/revision-identidad";
import type { Neuron } from "@/lib/neurons/neurons";
import type { PresenciaMedio } from "@/lib/neurons/presencia";

export const CLAVE_SESIONES_APPS = "starseed.neurons.sesiones-apps.v1";
export const EVENTO_SESIONES_APPS = "starseed:sesiones-apps";

export interface SesionAppLocal {
  appId: string;
  nombre: string;
  origen?: string;
  desde: number;
  activa: boolean;
  /** Huella del aparato donde corre la sesión (si la conoce la app). */
  huella?: string;
  /** Equipo/modelo del aparato. */
  equipo?: string;
  /** Sistema operativo del aparato. */
  so?: string;
}

export interface AparatoEnApp {
  clave: string;
  appId: string;
  appNombre: string;
  origen?: string;
  neuronaId: string;
  neuronaNombre: string;
  aparatoId: string;
  aparatoIdUnico: string;
  aparatoNombre: string;
  aparatoColor: string;
  syncEstado: EstadoSyncAparato;
  plataforma?: string;
  medio?: string;
  desde: number;
  esEsteAparato: boolean;
}

export interface GrupoAppExterna {
  appId: string;
  nombre: string;
  origen?: string;
  aparatosActivos: AparatoEnApp[];
}

export function normalizarAppId(nombreOId: string): string {
  return nombreOId
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "app";
}

/** Detecta sesiones activas en ESTE aparato leyendo las capas/apps locales sin inventar datos. */
export function detectarAppsLocalesActivas(ahora: number = Date.now()): SesionAppLocal[] {
  if (typeof window === "undefined") return [];
  const mapa = new Map<string, SesionAppLocal>();

  const poner = (s: SesionAppLocal) => {
    const k = normalizarAppId(s.appId || s.nombre);
    const prev = mapa.get(k);
    if (!prev || s.desde < prev.desde) mapa.set(k, { ...s, appId: k });
  };

  try {
    const raw = window.localStorage.getItem(CLAVE_SESIONES_APPS);
    if (raw) {
      const list = JSON.parse(raw) as unknown;
      if (Array.isArray(list)) {
        for (const item of list) {
          if (!item || typeof item !== "object") continue;
          const o = item as Partial<SesionAppLocal>;
          if (!o.activa || typeof o.nombre !== "string" || !o.nombre.trim()) continue;
          poner({
            appId: normalizarAppId(o.appId || o.nombre),
            nombre: o.nombre.trim().slice(0, 60),
            origen: typeof o.origen === "string" ? o.origen : undefined,
            desde: typeof o.desde === "number" && Number.isFinite(o.desde) ? o.desde : ahora,
            activa: true,
          });
        }
      }
    }
  } catch { /* almacenamiento no disponible */ }

  // Detectar Audiomorphic si está activo como capa de fondo en apariencia o tema activo
  try {
    const appCfgRaw = window.localStorage.getItem("starseed.appearance.v1") || window.localStorage.getItem("starseed-appearance");
    if (appCfgRaw) {
      const cfg = JSON.parse(appCfgRaw) as {
        osTheme?: string;
        background?: { layers?: Array<{ kind?: string; enabled?: boolean }> };
      };
      const audioLayer = cfg?.background?.layers?.find((l) => l.kind === "audiomorphic" && l.enabled !== false);
      if (audioLayer || cfg?.osTheme === "audiomorphic") {
        poner({
          appId: "audiomorphic",
          nombre: "Audiomorphic",
          origen: "Visualizador / capa audiovisual",
          desde: ahora,
          activa: true,
        });
      }
      if (cfg?.osTheme === "omnifrecuencias") {
        poner({
          appId: "omnifrecuencias",
          nombre: "Omnifrecuencias",
          origen: "Estación / tema sintonizado",
          desde: ahora,
          activa: true,
        });
      }
    }
  } catch { /* silencioso */ }

  // Detectar sesión viva de Omnifrecuencias / Estaciones si está guardada en localStorage
  try {
    const omniRaw = window.localStorage.getItem("starseed.estacion-vivo.activa.v1");
    if (omniRaw) {
      const omni = JSON.parse(omniRaw) as { app?: string; activa?: boolean; desde?: number } | null;
      if (omni?.activa) {
        const nom = (omni.app || "Omnifrecuencias").trim();
        poner({
          appId: normalizarAppId(nom),
          nombre: nom,
          origen: "Estación en vivo",
          desde: typeof omni.desde === "number" ? omni.desde : ahora,
          activa: true,
        });
      }
    }
  } catch { /* silencioso */ }

  return Array.from(mapa.values());
}

export function registrarSesionAppLocal(entrada: { appId?: string; nombre: string; origen?: string; activa?: boolean }): void {
  if (typeof window === "undefined") return;
  try {
    const actual = detectarAppsLocalesActivas();
    const id = normalizarAppId(entrada.appId || entrada.nombre);
    const resto = actual.filter((x) => x.appId !== id);
    const activa = entrada.activa !== false;
    const next: SesionAppLocal[] = activa
      ? [
          ...resto,
          {
            appId: id,
            nombre: entrada.nombre.trim().slice(0, 60) || id,
            origen: entrada.origen,
            desde: Date.now(),
            activa: true,
          },
        ]
      : resto;
    window.localStorage.setItem(CLAVE_SESIONES_APPS, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(EVENTO_SESIONES_APPS));
  } catch { /* silencioso */ }
}

export interface EntradaAgruparSesiones {
  presenciaMedios: readonly PresenciaMedio[];
  neuronas: readonly Neuron[];
  sesionesLocales: readonly SesionAppLocal[];
  neuronaActualId?: string | null;
  aparatoActual?: {
    id: string;
    idUnico: string;
    nombre: string;
    color: string;
    plataforma?: string;
    medio?: string;
  } | null;
}

/** Agrupa sesiones de otras apps (como Audiomorphic) identificando qué aparatos activos las están usando. Pura. */
export function agruparSesionesPorApp(e: EntradaAgruparSesiones): GrupoAppExterna[] {
  const grupos = new Map<string, GrupoAppExterna>();
  const neuronaPorId = new Map(e.neuronas.map((n) => [n.id, n]));

  const agregar = (ap: AparatoEnApp) => {
    const key = normalizarAppId(ap.appId || ap.appNombre);
    let g = grupos.get(key);
    if (!g) {
      g = { appId: key, nombre: ap.appNombre, origen: ap.origen, aparatosActivos: [] };
      grupos.set(key, g);
    }
    if (!g.aparatosActivos.some((x) => x.clave === ap.clave)) {
      g.aparatosActivos.push(ap);
    }
  };

  // 1. Sesiones anunciadas en tiempo real por cada medio conectado en presencia
  for (const m of e.presenciaMedios) {
    const apps = m.apps ?? [];
    if (!apps.length) continue;
    const neu = neuronaPorId.get(m.n);
    const apsNeu = neu ? aparatosDe(neu.capabilities) : [];
    const apMatch = apsNeu.find((a) => (m.ap?.id && a.id === m.ap.id) || (m.sid && a.id === m.sid)) ?? apsNeu[0];
    const aparatoId = m.ap?.id || m.sid || apMatch?.id || m.m;
    const aparatoNombre = m.ap?.nombre || apMatch?.nombre || neu?.name || m.etiqueta;
    const aparatoIdUnico = m.ap?.alias || apMatch?.idUnico || idUnicoPorDefecto({ id: aparatoId, nombre: aparatoNombre, so: m.plataforma });
    const aparatoColor = m.ap?.col || (apMatch ? colorAparatoDe(apMatch) : m.col || "#38bdf8");
    const syncEstado: EstadoSyncAparato = m.ap?.sync || (apMatch ? estadoSyncAparato(apMatch, { presente: true }).estado : "activa");

    for (const app of apps) {
      agregar({
        clave: `${normalizarAppId(app.id || app.nombre)}:${m.n}:${aparatoId}`,
        appId: normalizarAppId(app.id || app.nombre),
        appNombre: app.nombre,
        origen: app.origen,
        neuronaId: m.n,
        neuronaNombre: neu?.name || aparatoNombre,
        aparatoId,
        aparatoIdUnico,
        aparatoNombre,
        aparatoColor,
        syncEstado,
        plataforma: m.plataforma || neu?.capabilities?.platform,
        medio: m.etiqueta,
        desde: app.desde || m.t,
        esEsteAparato: Boolean(e.neuronaActualId && m.n === e.neuronaActualId && (!e.aparatoActual?.id || e.aparatoActual.id === aparatoId)),
      });
    }
  }

  // 2. Sesiones activas en ESTE aparato (aunque presencia Realtime no esté suscrita aún)
  if (e.sesionesLocales.length > 0) {
    const neuId = e.neuronaActualId || e.neuronas.find((n) => n.isThisDevice)?.id || "local";
    const neu = neuronaPorId.get(neuId);
    const apId = e.aparatoActual?.id || "este-aparato";
    const apNombre = e.aparatoActual?.nombre || neu?.name || "Este aparato";
    const apUnico = e.aparatoActual?.idUnico || idUnicoPorDefecto({ id: apId, nombre: apNombre });
    const apColor = e.aparatoActual?.color || "#38bdf8";

    for (const s of e.sesionesLocales) {
      if (!s.activa) continue;
      agregar({
        clave: `${normalizarAppId(s.appId || s.nombre)}:${neuId}:${apId}`,
        appId: normalizarAppId(s.appId || s.nombre),
        appNombre: s.nombre,
        origen: s.origen,
        neuronaId: neuId,
        neuronaNombre: neu?.name || apNombre,
        aparatoId: apId,
        aparatoIdUnico: apUnico,
        aparatoNombre: apNombre,
        aparatoColor: apColor,
        syncEstado: "activa",
        plataforma: e.aparatoActual?.plataforma || neu?.capabilities?.platform,
        medio: e.aparatoActual?.medio || "Este medio",
        desde: s.desde,
        esEsteAparato: true,
      });
    }
  }

  return Array.from(grupos.values()).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

export interface AparatoDeSesionResultado {
  aparato: AparatoVivo | null;
  neurona: Neuron | null;
  certeza: "segura" | "probable" | "desconocida";
  motivo: string;
}

/**
 * Casa una sesión de app con el aparato físico más probable entre los aparatos
 * de las neuronas de la cuenta. Usa `sonAparatosDistintos` al revés: el
 * candidato es el que NO es distinto de la sesión.
 * - Si la sesión trae huella y coincide exactamente → "segura"
 * - Si no hay huella pero equipo+SO coinciden → "probable"
 * - Si no hay suficiente info → "desconocida"
 * Pura, nunca lanza.
 */
export function aparatoDeSesion(
  sesion: SesionAppLocal,
  neuronas: readonly Neuron[],
): AparatoDeSesionResultado {
  const candidatos: Array<{ aparato: AparatoVivo; neurona: Neuron }> = [];

  for (const neurona of neuronas) {
    const aparatos = aparatosDe(neurona.capabilities);
    for (const ap of aparatos) {
      if (!estaVinculadoPorAparato(ap)) continue;
      candidatos.push({
        aparato: {
          id: ap.id,
          nombre: ap.nombre,
          idUnico: ap.idUnico ?? null,
          huella: ap.huella ?? null,
          equipo: ap.equipo ?? null,
          so: ap.so ?? null,
          ts: ap.visto,
        },
        neurona,
      });
    }
  }

  if (candidatos.length === 0) {
    return { aparato: null, neurona: null, certeza: "desconocida", motivo: "No hay aparatos vinculados en la cuenta" };
  }

  const sesionVivo: AparatoVivo = {
    id: "sesion",
    nombre: "",
    idUnico: null,
    huella: sesion.huella ?? null,
    equipo: sesion.equipo ?? null,
    so: sesion.so ?? null,
    ts: sesion.desde,
  };

  // Buscar coincidencia exacta por huella
  if (sesionVivo.huella) {
    const exacto = candidatos.find((c) => c.aparato.huella && c.aparato.huella === sesionVivo.huella);
    if (exacto) {
      return {
        aparato: exacto.aparato,
        neurona: exacto.neurona,
        certeza: "segura",
        motivo: `huella coincide con ${exacto.aparato.nombre} (${exacto.neurona.name})`,
      };
    }
  }

  // Buscar por equipo + SO (no móvil) o huella (móvil)
  const porEquipo = candidatos.find((c) => {
    if (!c.aparato.equipo || !sesionVivo.equipo) return false;
    if (!c.aparato.so || !sesionVivo.so) return false;
    const familiaSesion = familia(sesionVivo.so);
    const familiaAparato = familia(c.aparato.so);
    if (familiaSesion && familiaAparato && familiaSesion !== familiaAparato) return false;
    return normalizarEquipo(c.aparato.equipo) === normalizarEquipo(sesionVivo.equipo);
  });

  if (porEquipo) {
    const esMovil = ["android", "ios", "ipados"].includes(familia(porEquipo.aparato.so) || "");
    const certeza = esMovil && porEquipo.aparato.huella && sesionVivo.huella ? "probable" : "probable";
    return {
      aparato: porEquipo.aparato,
      neurona: porEquipo.neurona,
      certeza,
      motivo: `equipo y SO coinciden con ${porEquipo.aparato.nombre} (${porEquipo.neurona.name})`,
    };
  }

  // Si hay huella en la sesión pero no coincide con ninguna, no podemos saber
  if (sesionVivo.huella) {
    return { aparato: null, neurona: null, certeza: "desconocida", motivo: "Huella no coincide con ningún aparato conocido" };
  }

  // Sin huella ni equipo: no hay info suficiente
  return { aparato: null, neurona: null, certeza: "desconocida", motivo: "información insuficiente para identificar el aparato" };
}

/**
 * Incluye también las sesiones no activas vistas en los últimos 30 días,
 * marcadas con "ultimaVez" (ej. "hace 3 días").
 * Pura, nunca lanza.
 */
export function sesionesConHistorial(
  filas: readonly SesionAppLocal[],
  ahora: number = Date.now(),
): (SesionAppLocal & { ultimaVez?: string })[] {
  const VENTANA_MS = 30 * 24 * 3_600_000;
  const mapa = new Map<string, SesionAppLocal & { ultimaVez?: string }>();

  for (const f of filas) {
    if (!f || typeof f !== "object" || typeof f.nombre !== "string" || !f.nombre.trim()) continue;
    const id = normalizarAppId(f.appId || f.nombre);
    const desde = typeof f.desde === "number" && Number.isFinite(f.desde) ? f.desde : ahora;
    const existe = mapa.get(id);

    if (f.activa) {
      if (!existe || existe.desde < desde) {
        mapa.set(id, { ...f, appId: id, activa: true });
      }
    } else {
      if (ahora - desde >= VENTANA_MS) continue;
      if (!existe || (existe.activa === false && existe.desde < desde)) {
        mapa.set(id, { ...f, appId: id, activa: false, ultimaVez: haceTexto(ahora - desde) });
      }
    }
  }

  const resultado = Array.from(mapa.values());
  resultado.sort((a, b) => {
    if (a.activa && !b.activa) return -1;
    if (!a.activa && b.activa) return 1;
    return b.desde - a.desde;
  });
  return resultado;
}

function familia(so: string | null): string {
  const p = String(so ?? "").toLowerCase();
  if (!p) return "";
  if (p.includes("android")) return "android";
  if (p === "ios" || p.includes("iphone")) return "ios";
  if (p.includes("ipad")) return "ipados";
  if (p.includes("mac")) return "macos";
  if (p.includes("windows")) return "windows";
  if (p.includes("linux")) return "linux";
  return p;
}

function estaVinculadoPorAparato(ap: ReturnType<typeof aparatosDe>[0]): boolean {
  return ap.visto > 0;
}

function haceTexto(ms: number): string {
  const seg = Math.round(ms / 1000);
  if (seg < 60) return `hace ${seg} seg`;
  const min = Math.round(seg / 60);
  if (min < 60) return `hace ${min} min`;
  const horas = Math.round(min / 60);
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.round(horas / 24);
  return `hace ${dias} día${dias > 1 ? "s" : ""}`;
}
