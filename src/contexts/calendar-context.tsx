// src/contexts/calendar-context.tsx
'use client';

/**
 * Sincrómetro Unificado — Fuente única de verdad temporal del SOSD.
 *
 * (Antes "Calendario Unificado". Renombrado a Sincrómetro para reflejar que
 * el sistema mide la simultaneidad entre varios ciclos a la vez —
 * gregoriano, astrológico y lunar — sobre los mismos datos.)
 *
 * Esta store comparte la información entre /hub y /network/culture y cualquier
 * otra superficie que necesite los datos temporales del usuario. Mantiene
 * tres categorías:
 *   - events     → Eventos comunitarios y personales (con ubicación, aforo…)
 *   - reminders  → Recordatorios + alarmas configuradas por el usuario.
 *   - systemLogs → Hitos del sistema (votaciones, despliegues, hitos IA…).
 *
 * Cada ítem tiene una `layer` que permite filtrar visualmente desde el
 * sincrómetro, y un campo `visibility` que decide si está conectado a la Red
 * (público) o pertenece sólo al usuario (privado). El "Exocórtex" (IA personal)
 * accede al snapshot completo para razonar con contexto temporal.
 *
 * IMPORTANTE — Invariante de sincronización:
 * Todos los eventos, recordatorios y alarmas se guardan SIEMPRE en `date`
 * ISO (YYYY-MM-DD). El `SincrometroMode` activo solo determina cómo se VEN
 * — nunca cómo se almacenan. Por eso un evento creado en modo lunar es
 * visible idéntico en modo gregoriano y astrológico, y viceversa.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { communityEvents } from '@/lib/data';
import type { SincrometroMode } from '@/lib/sincrometro';
import {
  alCambiarCuenta,
  createEvent as createRemoteEvent,
  currentUserId,
  deleteEvent as deleteRemoteEvent,
  itemAEvento,
  leerEventos,
  updateEvent as updateRemoteEvent,
} from '@/lib/events/events-store';
import { listOsEventsForCalendar } from '@/lib/events/os-events-calendar';
import { listAgendaDemocratica, listVotingDeadlines } from '@/lib/events/governance-calendar';
import { onTableChange } from '@/lib/realtime/realtime';
import {
  EVENTO_AGENDAR,
  EVENTO_DESAGENDAR,
  type AgendarEventDetail,
  type DesagendarEventDetail,
} from '@/lib/calendario/agendar';
import {
  cargarSuscripciones,
  leerTodasLasSuscripciones,
  necesitaRefresco,
} from '@/lib/calendario/suscripciones';
import { instanteLocal, ocurreEn } from '@/lib/calendario/recurrencia';
import { fundirRemotos, nuevoId, seGuardaAqui } from '@/lib/calendario/fusion';
import { aplazar, guardarEstadoAvisos, leerEstadoAvisos } from '@/lib/calendario/avisos';

// ── Tipos ────────────────────────────────────────────────────────────────────
export type CalendarLayer =
  | 'politica'
  | 'cultura'
  | 'educacion'
  | 'bienestar'
  | 'personal'
  | 'recordatorios'
  | 'alarmas'
  | 'sistema'
  | 'externa';

export type CalendarVisibility = 'privado' | 'publico' | 'red';

export type CalendarRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';

export type CalendarPriority = 'baja' | 'normal' | 'alta';

/**
 * Aviso configurable asociado a un evento. Se dispara `leadMinutes` minutos
 * antes del comienzo del evento. Si `type === 'alarma'` reproduce sonido y
 * abre un modal modal con snooze/dismiss; si es `recordatorio` solo notifica.
 */
export interface EventReminder {
  id: string;
  /** Minutos antes del comienzo del evento. */
  leadMinutes: number;
  /** Recordatorio (silencioso) vs alarma (sonido + modal). */
  type: 'recordatorio' | 'alarma';
  /** Etiqueta opcional ("salir antes", "calentar voz"…). */
  label?: string;
}

export interface CalendarItem {
  id: string;
  title: string;
  description?: string;
  /** ISO date YYYY-MM-DD */
  date: string;
  /** ISO date final (para eventos multi-día). Si omitido = date. */
  endDate?: string;
  /** HH:MM (24h) — opcional para todo el día */
  time?: string;
  /** Duración estimada en minutos */
  durationMin?: number;
  /** Todo el día (ignora time/durationMin). */
  allDay?: boolean;
  layer: CalendarLayer;
  visibility: CalendarVisibility;
  location?: string;
  attendees?: number;
  capacity?: number;
  urgent?: boolean;
  priority?: CalendarPriority;
  tags?: string[];
  recurrence?: CalendarRecurrence;
  /** Color tag (clase Tailwind base) — derivado de layer si se omite. */
  color?: string;
  /** Avisos (recordatorios y alarmas) configurados para este evento. */
  reminders?: EventReminder[];
  /** Origen para integraciones con la Red (ej. id de propuesta, post…). */
  sourceRef?: string;
  createdAt?: string;
  /** Marcado por la IA como relevante (priorizado en sugerencias). */
  aiHighlight?: boolean;
  /** De qué tabla de la cuenta viene. Sin él, la entrada solo vive en este aparato. */
  remoto?: 'events' | 'os_events' | 'proposals';
  /** Cuenta dueña de la fila (solo en `events`). */
  ownerId?: string;
  /** Suscripción .ics de la que viene (esas entradas las rehace su conector). */
  suscripcionId?: string;
  /** `meta` tal como está en la base, para no perder campos de otras partes del OS al guardar. */
  meta?: Record<string, unknown>;
  /** Cambio hecho sin conexión que falta subir, y de qué cuenta es. */
  pendiente?: { que: 'crear' | 'guardar'; uid: string };
}

/** Aviso activo en pantalla — un evento con su aviso disparado. */
export interface ActiveAlert {
  itemId: string;
  reminderId: string;
  firedAt: number;
  /** Día de la repetición que avisa. */
  fecha?: string;
  /** Clave del aviso (ver `lib/calendario/avisos`), para aplazar justo esta repetición. */
  clave?: string;
}

export interface CalendarContextValue {
  items: CalendarItem[];
  visibleLayers: Record<CalendarLayer, boolean>;
  toggleLayer: (layer: CalendarLayer) => void;
  setAllLayers: (visible: boolean) => void;
  addItem: (item: Omit<CalendarItem, 'id' | 'createdAt'>) => CalendarItem;
  /** ¿Puede esta persona cambiar o borrar la entrada? De lo ajeno solo se tocan los avisos propios. */
  esEditable: (item: CalendarItem) => boolean;
  /** Sustituye todo lo que viene de una suscripción .ics (lista vacía = quitarlo). */
  ponerSuscripcion: (suscripcionId: string, items: CalendarItem[]) => void;
  updateItem: (id: string, patch: Partial<CalendarItem>) => void;
  removeItem: (id: string) => void;
  shareItem: (id: string) => void;
  addReminder: (itemId: string, reminder: Omit<EventReminder, 'id'>) => void;
  updateReminder: (itemId: string, reminderId: string, patch: Partial<EventReminder>) => void;
  removeReminder: (itemId: string, reminderId: string) => void;
  itemsByDate: (isoDate: string) => CalendarItem[];
  aiContextSnapshot: () => string;
  /** Aviso activo (alarma sonando o recordatorio en banner). */
  activeAlert: ActiveAlert | null;
  setActiveAlert: (a: ActiveAlert | null) => void;
  /** Aplaza un aviso N minutos (re-arma para volver a sonar). */
  snoozeAlert: (itemId: string, reminderId: string, minutes: number) => void;
  /** Marca un aviso como ya disparado en esta sesión (evita re-disparo). */
  markAlertFired: (itemId: string, reminderId: string) => void;
  isAlertFired: (itemId: string, reminderId: string) => boolean;
  /** Modo de sincrómetro activo (vista temporal). NO afecta el almacenamiento. */
  sincrometroMode: SincrometroMode;
  setSincrometroMode: (mode: SincrometroMode) => void;
}

// ── Metadatos de capa (color, etiqueta, descripción) ────────────────────────
export const LAYER_META: Record<
  CalendarLayer,
  { label: string; tone: string; bg: string; border: string; ring: string; dot: string; description: string }
> = {
  politica: {
    label: 'Política',
    tone: 'text-blue-300',
    bg: 'bg-blue-500/15',
    border: 'border-blue-500/30',
    ring: 'ring-blue-500/30',
    dot: 'bg-blue-500',
    description: 'Asambleas, votaciones y debates legislativos.',
  },
  cultura: {
    label: 'Cultura',
    tone: 'text-purple-300',
    bg: 'bg-purple-500/15',
    border: 'border-purple-500/30',
    ring: 'ring-purple-500/30',
    dot: 'bg-purple-500',
    description: 'Eventos artísticos, festivales y expresión.',
  },
  educacion: {
    label: 'Educación',
    tone: 'text-emerald-300',
    bg: 'bg-emerald-500/15',
    border: 'border-emerald-500/30',
    ring: 'ring-emerald-500/30',
    dot: 'bg-emerald-500',
    description: 'Talleres, grupos de estudio, mentorías y cursos.',
  },
  bienestar: {
    label: 'Bienestar',
    tone: 'text-cyan-300',
    bg: 'bg-cyan-500/15',
    border: 'border-cyan-500/30',
    ring: 'ring-cyan-500/30',
    dot: 'bg-cyan-500',
    description: 'Meditaciones, salud y comunidad.',
  },
  personal: {
    label: 'Personal',
    tone: 'text-pink-300',
    bg: 'bg-pink-500/15',
    border: 'border-pink-500/30',
    ring: 'ring-pink-500/30',
    dot: 'bg-pink-500',
    description: 'Eventos de tu agenda privada.',
  },
  recordatorios: {
    label: 'Recordatorios',
    tone: 'text-amber-300',
    bg: 'bg-amber-500/15',
    border: 'border-amber-500/30',
    ring: 'ring-amber-500/30',
    dot: 'bg-amber-500',
    description: 'Notas con fecha y tareas pendientes.',
  },
  alarmas: {
    label: 'Alarmas',
    tone: 'text-red-300',
    bg: 'bg-red-500/15',
    border: 'border-red-500/30',
    ring: 'ring-red-500/30',
    dot: 'bg-red-500',
    description: 'Avisos activos con notificación programada.',
  },
  sistema: {
    label: 'Logs del Sistema',
    tone: 'text-slate-300',
    bg: 'bg-slate-500/15',
    border: 'border-slate-400/30',
    ring: 'ring-slate-400/30',
    dot: 'bg-slate-400',
    description: 'Eventos automáticos del SOSD: votos, despliegues, sincronizaciones.',
  },
  externa: {
    label: 'Capas Externas',
    tone: 'text-indigo-300',
    bg: 'bg-indigo-500/15',
    border: 'border-indigo-400/30',
    ring: 'ring-indigo-400/30',
    dot: 'bg-indigo-400',
    description: 'Bases de datos y servidores conectados.',
  },
};

export const ALL_LAYERS: CalendarLayer[] = [
  'politica',
  'cultura',
  'educacion',
  'bienestar',
  'personal',
  'recordatorios',
  'alarmas',
  'sistema',
  'externa',
];

// Mapea el "type" textual de communityEvents → capa estructurada
const typeToLayer = (type: string): CalendarLayer => {
  const t = type.toLowerCase();
  if (t.includes('polít') || t.includes('politic')) return 'politica';
  if (t.includes('cultur') || t.includes('arte')) return 'cultura';
  if (t.includes('educ') || t.includes('hackathon') || t.includes('clase') || t.includes('taller')) return 'educacion';
  if (t.includes('bien') || t.includes('medit') || t.includes('salud')) return 'bienestar';
  return 'personal';
};

// ── Seed ────────────────────────────────────────────────────────────────────
// Sin semillas de ejemplo: los eventos, recordatorios, alarmas y logs provienen
// SIEMPRE de fuentes reales (Supabase, entradas del usuario, gobernanza).
// Petición explícita del usuario (2026-07-01): ningún dato falso de
// reuniones/eventos en ningún perfil ni cuenta del sistema.
const seedItems: CalendarItem[] = [];

// ── Contexto ────────────────────────────────────────────────────────────────
const CalendarContext = createContext<CalendarContextValue | null>(null);

const SINCROMETRO_MODE_KEY = 'starseed.sincrometro.mode.v1';
const CALENDARIO_ITEMS_KEY = 'starseed.calendario.items.v1';
/** Entradas borradas sin conexión: no vuelven a salir y se borran de la cuenta al reconectar. */
const CALENDARIO_BORRADOS_KEY = 'starseed.calendario.borrados.v1';
const REFRESCO_SUSCRIPCIONES_MS = 10 * 60 * 1000;

function leerBorrados(): Set<string> {
  try {
    const v = JSON.parse(window.localStorage.getItem(CALENDARIO_BORRADOS_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

function guardarBorrados(ids: Set<string>): void {
  try {
    window.localStorage.setItem(CALENDARIO_BORRADOS_KEY, JSON.stringify([...ids].slice(-500)));
  } catch {
    /* sin almacenamiento */
  }
}

function loadPersistedItems(): CalendarItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const stored = window.localStorage.getItem(CALENDARIO_ITEMS_KEY);
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    if (!Array.isArray(parsed)) return [];
    // Solo cargamos entradas propias (no 'externa') — las externas las rehace su conector
    return parsed.filter(seGuardaAqui);
  } catch {
    return [];
  }
}

function savePersistedItems(items: CalendarItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    // Solo guardamos entradas propias (no 'externa')
    const ownItems = items.filter(seGuardaAqui);
    window.localStorage.setItem(CALENDARIO_ITEMS_KEY, JSON.stringify(ownItems));
  } catch {
    /* ignore: storage disabled or quota exceeded */
  }
}

function loadInitialMode(): SincrometroMode {
  if (typeof window === 'undefined') return 'gregoriano';
  try {
    const stored = window.localStorage.getItem(SINCROMETRO_MODE_KEY);
    if (stored === 'gregoriano' || stored === 'astrologico' || stored === 'lunar') {
      return stored;
    }
  } catch {
    /* ignore: SSR or storage disabled */
  }
  return 'gregoriano';
}

export function CalendarProvider({ children }: { children: ReactNode }) {
  // Lo guardado en el aparato se lee tras montar: leerlo aquí haría distinto el HTML del servidor.
  const [items, setItems] = useState<CalendarItem[]>(seedItems);
  const itemsRef = useRef<CalendarItem[]>(items);
  const cargadoRef = useRef(false);
  const uidRef = useRef<string | null>(null);
  const [uid, setUid] = useState<string | null>(null);

  /** Única forma de cambiar la lista: la referencia va al día aunque React aún no haya pintado. */
  const aplicar = useCallback((fn: (prev: CalendarItem[]) => CalendarItem[]) => {
    itemsRef.current = fn(itemsRef.current);
    setItems(itemsRef.current);
  }, []);
  const [visibleLayers, setVisibleLayers] = useState<Record<CalendarLayer, boolean>>(
    ALL_LAYERS.reduce((acc, l) => ({ ...acc, [l]: true }), {} as Record<CalendarLayer, boolean>)
  );
  const [activeAlert, setActiveAlert] = useState<ActiveAlert | null>(null);
  const [sincrometroMode, setSincrometroModeState] = useState<SincrometroMode>('gregoriano');
  // Set de "itemId::reminderId" ya disparados (lo que ya sonó por fecha vive en `avisos.ts`).
  const firedAlertsRef = useRef<Set<string>>(new Set());

  // Cargar items persistidos al montar (cliente only) — antes de eventos remotos
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const persisted = loadPersistedItems();
    cargadoRef.current = true;
    if (persisted.length === 0) return;
    aplicar((prev) => {
      const vistos = new Set(prev.map((it) => it.id));
      return [...prev, ...persisted.filter((it) => !vistos.has(it.id))];
    });
  }, [aplicar]);

  // Leer modo guardado en useEffect tras montar para evitar mismatch servidor/cliente
  useEffect(() => {
    const stored = loadInitialMode();
    setSincrometroModeState(stored);
  }, []);

  // Persistir items propios (no 'externa') en localStorage tras cada cambio
  useEffect(() => {
    if (typeof window === 'undefined' || !cargadoRef.current) return;
    savePersistedItems(items);
  }, [items]);

  // ── Eventos reales (Supabase) ──────────────────────────────────────────────
  // ADITIVO: los eventos de la tabla `events` se MEZCLAN con la semilla local
  // (`communityEvents` + recordatorios/logs). Si no hay sesión o red, la lista
  // sigue siendo la semilla — el calendario nunca deja de funcionar.
  //
  // Los cambios de una misma entrada suben en orden y de uno en uno. Mientras uno viaja,
  // manda lo que se ve en pantalla y no la copia (más vieja) que llegue de la base.
  const colaRef = useRef(new Map<string, Promise<unknown>>());
  const encolar = useCallback((id: string, tarea: () => Promise<unknown>) => {
    const siguiente = (colaRef.current.get(id) ?? Promise.resolve()).then(tarea).catch(() => undefined);
    colaRef.current.set(id, siguiente);
    void siguiente.then(() => {
      if (colaRef.current.get(id) === siguiente) colaRef.current.delete(id);
    });
  }, []);

  const marcar = useCallback(
    (id: string, cambios: Partial<CalendarItem>) =>
      aplicar((prev) => prev.map((it) => (it.id === id ? { ...it, ...cambios } : it))),
    [aplicar]
  );

  /** Guarda en la cuenta una entrada nueva; sin conexión queda apuntada para después. */
  const subirNueva = useCallback((id: string) => {
    encolar(id, async () => {
      const item = itemsRef.current.find((it) => it.id === id);
      if (!item) return;
      const creada = await createRemoteEvent(itemAEvento(item));
      if (creada) {
        marcar(id, { remoto: 'events', ownerId: creada.ownerId, pendiente: undefined });
        return;
      }
      const cuenta = await currentUserId();
      if (cuenta) marcar(id, { pendiente: { que: 'crear', uid: cuenta } });
    });
  }, [encolar, marcar]);

  /** Guarda en la cuenta los cambios de una entrada propia. */
  const subirCambio = useCallback((id: string) => {
    encolar(id, async () => {
      const item = itemsRef.current.find((it) => it.id === id);
      if (!item || item.remoto !== 'events' || !item.ownerId || item.ownerId !== uidRef.current) return;
      const { id: _id, ...fila } = itemAEvento(item);
      const guardada = await updateRemoteEvent(id, {
        ...fila,
        description: fila.description ?? null,
        location: fila.location ?? null,
      });
      marcar(id, { pendiente: guardada ? undefined : { que: 'guardar', uid: item.ownerId } });
    });
  }, [encolar, marcar]);

  const reloadRemoteEvents = useCallback(async () => {
    try {
      // Cuatro fuentes REMOTAS: `events` (Sincrómetro), `os_events` (sociales) y
      // `proposals` (cierres de votación, solo lectura),
      // más la agenda democrática (votaciones y asambleas). Ninguna lanza.
      const [events, osEvents, deadlines, democracia] = await Promise.all([
        leerEventos(),
        listOsEventsForCalendar(),
        listVotingDeadlines(),
        listAgendaDemocratica(),
      ]);
      uidRef.current = events.uid;
      setUid(events.uid);

      const borrados = leerBorrados();
      aplicar((prev) =>
        fundirRemotos(prev, {
          ok: events.ok,
          uid: events.uid,
          events: events.items,
          osEvents,
          proposals: [...deadlines, ...democracia],
          borrados,
          enVuelo: new Set(colaRef.current.keys()),
        })
      );
      if (!events.ok || !events.uid) return;

      // De vuelta con conexión: se sube lo que quedó pendiente de ESTA cuenta.
      for (const it of itemsRef.current) {
        if (it.pendiente?.uid !== events.uid || colaRef.current.has(it.id)) continue;
        if (it.pendiente.que === 'crear') subirNueva(it.id);
        else subirCambio(it.id);
      }
      const propios = new Set(events.items.filter((it) => it.ownerId === events.uid).map((it) => it.id));
      for (const id of borrados) {
        if (propios.has(id)) encolar(id, () => deleteRemoteEvent(id));
        else {
          borrados.delete(id);
          guardarBorrados(borrados);
        }
      }
    } catch {
      /* degradación silenciosa: conservamos lo que ya había */
    }
  }, [aplicar, encolar, subirNueva, subirCambio]);

  // Carga inicial de eventos reales (sólo en cliente) + suscripción realtime
  // para sincronizar altas/cambios/bajas en vivo. SSR-safe: en el servidor no
  // se ejecuta nada. Si la suscripción no puede crearse, degrada a no-op.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    void reloadRemoteEvents();
    // Una importación mete muchas filas seguidas: se relee una vez, no una por fila.
    let espera: ReturnType<typeof setTimeout> | undefined;
    const releer = () => {
      clearTimeout(espera);
      espera = setTimeout(() => void reloadRemoteEvents(), 400);
    };
    window.addEventListener('online', releer);
    // Suscripciones realtime a las tres tablas que alimentan el calendario.
    // Cada `onTableChange` es SSR-safe y degrada a no-op si no está disponible.
    const unsubs = [
      onTableChange('events', {}, releer),
      onTableChange('os_events', {}, releer),
      onTableChange('proposals', {}, releer),
      alCambiarCuenta(releer),
    ];
    return () => {
      clearTimeout(espera);
      window.removeEventListener('online', releer);
      for (const u of unsubs) {
        try {
          u();
        } catch {
          /* noop */
        }
      }
    };
  }, [reloadRemoteEvents]);

  const ponerSuscripcion: CalendarContextValue['ponerSuscripcion'] = useCallback((suscripcionId, nuevos) => {
    aplicar((prev) => [...prev.filter((it) => it.suscripcionId !== suscripcionId), ...nuevos]);
  }, [aplicar]);

  // Suscripciones .ics: todas al abrir y, después, cada una cuando le toca según su frecuencia.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let mounted = true;
    const leer = async (soloVencidas: boolean) => {
      try {
        if (soloVencidas && !cargarSuscripciones().some(necesitaRefresco)) return;
        const resultados = await leerTodasLasSuscripciones({ soloVencidas });
        if (!mounted) return;
        // Si una falla se conserva lo último que se leyó de ella.
        for (const r of resultados) if (!r.error) ponerSuscripcion(r.suscripcionId, r.items);
      } catch {
        /* degradación silenciosa: sin suscripciones externas */
      }
    };
    void leer(false);
    const id = setInterval(() => void leer(true), REFRESCO_SUSCRIPCIONES_MS);
    return () => {
      mounted = false;
      clearInterval(id);
    };
  }, [ponerSuscripcion]);

  const setSincrometroMode = useCallback((mode: SincrometroMode) => {
    setSincrometroModeState(mode);
    if (typeof window !== 'undefined') {
      try { window.localStorage.setItem(SINCROMETRO_MODE_KEY, mode); } catch { /* noop */ }
    }
  }, []);

  const toggleLayer = useCallback((layer: CalendarLayer) => {
    setVisibleLayers((prev) => ({ ...prev, [layer]: !prev[layer] }));
  }, []);

  const setAllLayers = useCallback((visible: boolean) => {
    setVisibleLayers(ALL_LAYERS.reduce((acc, l) => ({ ...acc, [l]: visible }), {} as Record<CalendarLayer, boolean>));
  }, []);

  const addItem: CalendarContextValue['addItem'] = useCallback((data) => {
    const newItem: CalendarItem = {
      recurrence: 'none',
      ...data,
      // El id es definitivo desde el principio: el mismo aquí y en la base de la cuenta.
      id: nuevoId(),
      createdAt: new Date().toISOString(),
    };
    // Se ve al instante y, con sesión, se guarda en la cuenta por detrás.
    aplicar((prev) => [...prev, newItem]);
    subirNueva(newItem.id);
    return newItem;
  }, [aplicar, subirNueva]);

  const esEditable: CalendarContextValue['esEditable'] = useCallback(
    (item) => !item.suscripcionId && (!item.remoto || (item.remoto === 'events' && !!uid && item.ownerId === uid)),
    [uid]
  );

  const updateItem: CalendarContextValue['updateItem'] = useCallback((id, patch) => {
    marcar(id, patch);
    subirCambio(id);
  }, [marcar, subirCambio]);

  const removeItem: CalendarContextValue['removeItem'] = useCallback((id) => {
    const item = itemsRef.current.find((it) => it.id === id);
    aplicar((prev) => prev.filter((it) => it.id !== id));
    if (!item || item.suscripcionId || (item.remoto && item.remoto !== 'events')) return;
    encolar(id, async () => {
      // También una recién creada: su alta va delante en la misma cola.
      const cuenta = await currentUserId();
      if (!cuenta || (item.ownerId && item.ownerId !== cuenta)) return;
      if (await deleteRemoteEvent(id)) return;
      const borrados = leerBorrados();
      borrados.add(id);
      guardarBorrados(borrados);
    });
  }, [aplicar, encolar]);

  // Entrada única del OS: `agendar` / `desagendarConEvento` emiten eventos del navegador.
  // Con `sourceRef` se actualiza lo ya agendado en vez de duplicarlo; al quitar vale id o sourceRef.
  useEffect(() => {
    const alAgendar = (e: Event) => {
      const { item } = (e as CustomEvent<AgendarEventDetail>).detail;
      const previo = item.sourceRef ? itemsRef.current.find((it) => it.sourceRef === item.sourceRef && !it.id.startsWith('dem-')) : undefined;
      if (previo) {
        const { id: _id, createdAt: _createdAt, ...cambios } = item;
        updateItem(previo.id, cambios);
      } else addItem(item);
    };
    const alDesagendar = (e: Event) => {
      const { id } = (e as CustomEvent<DesagendarEventDetail>).detail;
      itemsRef.current.filter((it) => it.id === id || it.sourceRef === id).forEach((it) => removeItem(it.id));
    };
    window.addEventListener(EVENTO_AGENDAR, alAgendar);
    window.addEventListener(EVENTO_DESAGENDAR, alDesagendar);
    return () => {
      window.removeEventListener(EVENTO_AGENDAR, alAgendar);
      window.removeEventListener(EVENTO_DESAGENDAR, alDesagendar);
    };
  }, [addItem, updateItem, removeItem]);

  // Quitar de la Red vuelve a privado: dejarla «pública» seguiría enseñándola a cualquiera.
  const shareItem: CalendarContextValue['shareItem'] = useCallback((id) => {
    const item = itemsRef.current.find((it) => it.id === id);
    if (item) updateItem(id, { visibility: item.visibility === 'red' ? 'privado' : 'red' });
  }, [updateItem]);

  const cambiarAvisos = useCallback((itemId: string, fn: (r: EventReminder[]) => EventReminder[]) => {
    const item = itemsRef.current.find((it) => it.id === itemId);
    if (item) updateItem(itemId, { reminders: fn(item.reminders ?? []) });
  }, [updateItem]);

  const addReminder: CalendarContextValue['addReminder'] = useCallback((itemId, reminder) => {
    const id = `rmd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    cambiarAvisos(itemId, (rs) => [...rs, { ...reminder, id }]);
  }, [cambiarAvisos]);

  const updateReminder: CalendarContextValue['updateReminder'] = useCallback((itemId, reminderId, patch) => {
    cambiarAvisos(itemId, (rs) => rs.map((r) => (r.id === reminderId ? { ...r, ...patch } : r)));
  }, [cambiarAvisos]);

  const removeReminder: CalendarContextValue['removeReminder'] = useCallback((itemId, reminderId) => {
    cambiarAvisos(itemId, (rs) => rs.filter((r) => r.id !== reminderId));
    firedAlertsRef.current.delete(`${itemId}::${reminderId}`);
  }, [cambiarAvisos]);

  const itemsByDate = useCallback(
    (isoDate: string) => items.filter((it) => ocurreEn(it, isoDate)),
    [items]
  );

  const aiContextSnapshot = useCallback(() => {
    // Snapshot que el Exocórtex inyecta como contexto para responder con
    // conocimiento del calendario completo del usuario.
    const lines = items
      .slice()
      .sort((a, b) => (a.date + (a.time ?? '')).localeCompare(b.date + (b.time ?? '')))
      .map((it) => {
        const layer = LAYER_META[it.layer].label;
        const time = it.allDay ? ' (todo el día)' : it.time ? ` ${it.time}` : '';
        const vis = it.visibility === 'red' ? '[público en la Red]' : it.visibility === 'publico' ? '[público]' : '[privado]';
        const reminders = it.reminders?.length ? ` · avisos: ${it.reminders.length}` : '';
        return `• ${it.date}${time} — ${layer} — ${it.title} ${vis}${reminders}`;
      });
    return ['CONTEXTO_TEMPORAL_USUARIO', ...lines].join('\n');
  }, [items]);

  const markAlertFired = useCallback((itemId: string, reminderId: string) => {
    firedAlertsRef.current.add(`${itemId}::${reminderId}`);
  }, []);

  const isAlertFired = useCallback((itemId: string, reminderId: string) => {
    return firedAlertsRef.current.has(`${itemId}::${reminderId}`);
  }, []);

  const snoozeAlert: CalendarContextValue['snoozeAlert'] = useCallback((itemId, reminderId, minutes) => {
    // Se aplaza esta repetición sin tocar la antelación elegida («5 min antes» sigue siéndolo).
    firedAlertsRef.current.delete(`${itemId}::${reminderId}`);
    const clave = activeAlert?.clave;
    if (clave) guardarEstadoAvisos(aplazar(leerEstadoAvisos(), clave, Date.now() + minutes * 60_000));
    setActiveAlert(null);
  }, [activeAlert]);

  const value = useMemo<CalendarContextValue>(
    () => ({
      items,
      visibleLayers,
      toggleLayer,
      setAllLayers,
      addItem,
      esEditable,
      ponerSuscripcion,
      updateItem,
      removeItem,
      shareItem,
      addReminder,
      updateReminder,
      removeReminder,
      itemsByDate,
      aiContextSnapshot,
      activeAlert,
      setActiveAlert,
      snoozeAlert,
      markAlertFired,
      isAlertFired,
      sincrometroMode,
      setSincrometroMode,
    }),
    [
      items,
      visibleLayers,
      toggleLayer,
      setAllLayers,
      addItem,
      esEditable,
      ponerSuscripcion,
      updateItem,
      removeItem,
      shareItem,
      addReminder,
      updateReminder,
      removeReminder,
      itemsByDate,
      aiContextSnapshot,
      activeAlert,
      snoozeAlert,
      markAlertFired,
      isAlertFired,
      sincrometroMode,
      setSincrometroMode,
    ]
  );

  return <CalendarContext.Provider value={value}>{children}</CalendarContext.Provider>;
}

export function useCalendar(): CalendarContextValue {
  const ctx = useContext(CalendarContext);
  // Fallback seguro durante prerender/build (SSG) de páginas como /hub:
  // en runtime el <CalendarProvider> de AppProviders provee el valor real.
  // Lanzar error aquí rompía el build de Vercel (prerender fuera de provider).
  if (!ctx) {
    return {
      items: [],
      visibleLayers: ALL_LAYERS.reduce((acc, l) => ({ ...acc, [l]: true }), {} as Record<CalendarLayer, boolean>),
      toggleLayer: () => undefined as any,
      setAllLayers: () => undefined as any,
      addItem: () => undefined as any,
      esEditable: () => false,
      ponerSuscripcion: () => undefined as any,
      updateItem: () => undefined as any,
      removeItem: () => undefined as any,
      shareItem: () => undefined as any,
      addReminder: () => undefined as any,
      updateReminder: () => undefined as any,
      removeReminder: () => undefined as any,
      itemsByDate: () => [],
      aiContextSnapshot: () => '',
      activeAlert: null,
      setActiveAlert: () => undefined as any,
      snoozeAlert: () => undefined as any,
      markAlertFired: () => undefined as any,
      isAlertFired: () => false,
      sincrometroMode: 'gregoriano',
      setSincrometroMode: () => undefined as any,
    };
  }
  return ctx;
}

// ── Alias semánticos de Sincrómetro ──────────────────────────────────────
// La store es la misma; estos nombres permiten que el código nuevo lea como
// "sincrómetro" mientras los consumidores anteriores siguen funcionando.

/** Alias canónico moderno del provider; idéntico a `CalendarProvider`. */
export const SincrometroProvider = CalendarProvider;
/** Hook canónico moderno; idéntico a `useCalendar`. */
export const useSincrometro = useCalendar;
export type SincrometroItem = CalendarItem;
export type SincrometroLayer = CalendarLayer;
export type SincrometroVisibility = CalendarVisibility;
export type SincrometroContextValue = CalendarContextValue;

// ── Helpers de fecha (sin libs) ─────────────────────────────────────────────
export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export function formatLongDate(iso: string, locale = 'es-ES'): string {
  return parseISODate(iso).toLocaleDateString(locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

/** Devuelve la fecha+hora del evento como timestamp en ms. */
export function eventDateTimeMs(item: Pick<CalendarItem, 'date' | 'time' | 'allDay'>): number {
  return instanteLocal(item.date, item.time, item.allDay);
}

/** Devuelve el ms en que un aviso debería dispararse. */
export function reminderFireMs(item: CalendarItem, reminder: EventReminder): number {
  return eventDateTimeMs(item) - reminder.leadMinutes * 60 * 1000;
}

/** Formatea un leadMinutes a texto legible: "15 min antes", "1 día antes"… */
export function formatLeadTime(leadMinutes: number): string {
  if (leadMinutes <= 0) return 'En el momento';
  if (leadMinutes < 60) return `${leadMinutes} min antes`;
  if (leadMinutes < 60 * 24) {
    const h = Math.round((leadMinutes / 60) * 10) / 10;
    return `${h % 1 === 0 ? h.toFixed(0) : h} h antes`;
  }
  const d = Math.round((leadMinutes / (60 * 24)) * 10) / 10;
  if (d < 7) return `${d % 1 === 0 ? d.toFixed(0) : d} día${d === 1 ? '' : 's'} antes`;
  const w = Math.round((leadMinutes / (60 * 24 * 7)) * 10) / 10;
  return `${w % 1 === 0 ? w.toFixed(0) : w} semana${w === 1 ? '' : 's'} antes`;
}

/** Presets de tiempo (en minutos) para el editor de avisos. */
export const REMINDER_PRESETS: { label: string; minutes: number }[] = [
  { label: '5 min', minutes: 5 },
  { label: '15 min', minutes: 15 },
  { label: '30 min', minutes: 30 },
  { label: '1 h', minutes: 60 },
  { label: '2 h', minutes: 120 },
  { label: '1 día', minutes: 60 * 24 },
  { label: '2 días', minutes: 60 * 24 * 2 },
  { label: '1 semana', minutes: 60 * 24 * 7 },
];
