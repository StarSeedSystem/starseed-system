// src/components/calendar/external-calendar-connectors.tsx
'use client';

/**
 * Conectores externos de calendario: Google, Apple/iCloud, Outlook/Microsoft,
 * CalDAV, .ics URL, Proton Calendar, Nextcloud.
 *
 * Cada conector activado se materializa como:
 *   - Una "capa" virtual en el Sincrómetro
 *   - Un nodo en el Cerebro (kind: mcp) conectado a self con 'uses'
 *   - Una entrada en MEMORY admin (storage del nodo apunta al servicio)
 *
 * La integración real con OAuth/CalDAV vive en /api/calendars/* (mock por ahora;
 * en producción usaríamos el flujo OAuth/PKCE estándar).
 *
 * Nuevas funciones (1218a):
 *   - Importar archivo .ics (lectura única)
 *   - Suscribirse por URL (refresco periódico vía /api/calendario/suscripcion)
 *   - Exportar mi calendario (.ics)
 *   - Lista de suscripciones con refrescar/quitar
 *   - Google/Proton indican qué falta para conectar (no solo "enabled: false")
 */

import { useEffect, useState, useCallback } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  Cloud,
  Apple,
  Mail,
  Globe,
  Link as LinkIcon,
  ShieldCheck,
  ExternalLink,
  CalendarClock,
  Zap,
  Upload,
  Download,
  RefreshCw,
  Trash2,
  FileText,
  Link2,
  AlertCircle,
  CheckCircle,
} from 'lucide-react';
import { getLivingGraphStore } from '@/hermes-integration/living-graph-store';
import {
  fetchCalendarEvents,
  testCalcom,
  CALCOM_DEFAULT_BASE,
} from '@/lib/integrations/services/calcom';
import {
  cargarSuscripciones,
  guardarSuscripciones,
  agregarSuscripcion,
  actualizarSuscripcion,
  eliminarSuscripcion,
  alternarSuscripcion,
  leerTodasLasSuscripciones,
  obtenerItemsExternos,
  type SuscripcionCalendario,
} from '@/lib/calendario/suscripciones';
import { escribirIcs } from '@/lib/calendario/ics';
import { useCalendar } from '@/contexts/calendar-context';

interface ExternalCalendar {
  id: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  authKind: 'oauth' | 'caldav' | 'ics-url' | 'app-password' | 'api-key';
  enabled: boolean;
  account?: string;
  url?: string;
  apiKey?: string;
  lastSync?: string;
  syncedCount?: number;
  /** Qué falta para poder conectar (para OAuth/CalDAV que requieren credenciales). */
  requiere?: string[];
}

const STORAGE_KEY = 'starseed.external-calendars.v1';

const SEED: ExternalCalendar[] = [
  {
    id: 'google',
    label: 'Google Calendar',
    description: 'Sincronización OAuth con tu cuenta Google.',
    icon: Cloud,
    color: '#4285F4',
    authKind: 'oauth',
    enabled: false,
    requiere: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  },
  {
    id: 'calcom',
    label: 'Cal.com',
    description: 'Agendamiento open source (API v2). Lee tus reservas en la red.',
    icon: CalendarClock,
    color: '#292929',
    authKind: 'api-key',
    enabled: false,
    url: CALCOM_DEFAULT_BASE,
  },
  {
    id: 'icloud',
    label: 'Apple iCloud',
    description: 'CalDAV con tu Apple ID (app password).',
    icon: Apple,
    color: '#a3a3a3',
    authKind: 'app-password',
    enabled: false,
  },
  {
    id: 'outlook',
    label: 'Microsoft 365',
    description: 'OAuth con Outlook / Microsoft 365.',
    icon: Mail,
    color: '#0078D4',
    authKind: 'oauth',
    enabled: false,
    requiere: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'],
  },
  {
    id: 'caldav',
    label: 'CalDAV genérico',
    description: 'Cualquier servidor CalDAV (Nextcloud, Radicale, etc.).',
    icon: Globe,
    color: '#22c55e',
    authKind: 'caldav',
    enabled: false,
  },
  {
    id: 'ics',
    label: 'ICS por URL',
    description: 'Suscripción de solo lectura a un calendario .ics.',
    icon: LinkIcon,
    color: '#a78bfa',
    authKind: 'ics-url',
    enabled: false,
  },
  {
    id: 'proton',
    label: 'Proton Calendar',
    description: 'CalDAV con Proton (Bridge requerido).',
    icon: ShieldCheck,
    color: '#6d4aff',
    authKind: 'caldav',
    enabled: false,
    requiere: ['PROTON_BRIDGE_URL', 'PROTON_USERNAME', 'PROTON_APP_PASSWORD'],
  },
];

const CALENDAR_EVENTS_EVENT = 'starseed:external-calendar-events';
const IMPORT_EVENT = 'starseed:calendar-import';

function loadConnectors(): ExternalCalendar[] {
  if (typeof window === 'undefined') return SEED;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as ExternalCalendar[];
      const known = new Set(parsed.map((p) => p.id));
      const merged = [...parsed, ...SEED.filter((s) => !known.has(s.id))];
      return merged.map((m) => ({ ...m, icon: SEED.find((s) => s.id === m.id)?.icon ?? Cloud }));
    }
  } catch { /* noop */ }
  return SEED;
}

function persistConnectors(items: ExternalCalendar[]) {
  if (typeof window === 'undefined') return;
  try {
    const stripped = items.map(({ icon, ...rest }) => rest);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stripped));
  } catch { /* noop */ }
}

function checkOAuthConfig(connector: ExternalCalendar): { ok: boolean; faltantes: string[] } {
  if (!connector.requiere || connector.requiere.length === 0) return { ok: true, faltantes: [] };
  const faltantes = connector.requiere.filter((key) => !process.env[key] && !process.env[`NEXT_PUBLIC_${key}`]);
  return { ok: faltantes.length === 0, faltantes };
}

export function ExternalCalendarConnectors() {
  const [connectors, setConnectors] = useState<ExternalCalendar[]>(SEED);
  const [suscripciones, setSuscripciones] = useState<SuscripcionCalendario[]>([]);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [subscribeDialogOpen, setSubscribeDialogOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [subscribeUrl, setSubscribeUrl] = useState('');
  const [subscribeNombre, setSubscribeNombre] = useState('');
  const [subscribeColor, setSubscribeColor] = useState('#a78bfa');
  const [subscribeFrecuencia, setSubscribeFrecuencia] = useState<'manual' | '1h' | '6h' | '12h' | '24h'>('manual');
  const [loadingImport, setLoadingImport] = useState(false);
  const [loadingSubscribe, setLoadingSubscribe] = useState(false);
  const [loadingExport, setLoadingExport] = useState(false);
  const [refrescandoSubId, setRefrescandoSubId] = useState<string | null>(null);

  const { addItem } = useCalendar();

  useEffect(() => {
    setConnectors(loadConnectors());
    setSuscripciones(cargarSuscripciones());
  }, []);

  const updateConnector = useCallback((id: string, patch: Partial<ExternalCalendar>) => {
    setConnectors((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, ...patch } : c));
      persistConnectors(next);
      return next;
    });
  }, []);

  const toggleConnector = useCallback((c: ExternalCalendar) => {
    const config = checkOAuthConfig(c);
    if (!c.enabled && !config.ok) {
      toast.error(`Faltan variables de entorno: ${config.faltantes.join(', ')}`);
      return;
    }
    updateConnector(c.id, { enabled: !c.enabled });
    if (!c.enabled) {
      try {
        const store = getLivingGraphStore();
        const nodeId = `external-cal-${c.id}`;
        if (!store.getNode(nodeId)) {
          store.addNode({
            id: nodeId,
            kind: 'mcp',
            label: c.label,
            description: c.description,
          } as any);
        }
        store.addEdge({ sourceId: 'self', targetId: nodeId, kind: 'uses', origin: 'system' });
      } catch { /* noop */ }
      toast.success(`${c.label} conectado.`);
    } else {
      toast.success(`${c.label} desconectado.`);
    }
  }, [updateConnector]);

  const syncConnector = useCallback(async (c: ExternalCalendar) => {
    if (c.authKind === 'api-key' && c.id === 'calcom') {
      const base = (c.url ?? '').trim() || CALCOM_DEFAULT_BASE;
      const key = (c.apiKey ?? '').trim();
      if (!key) {
        toast.error('Añade tu API key de Cal.com para sincronizar.');
        return;
      }
      toast.info('Leyendo reservas de Cal.com…');
      const res = await fetchCalendarEvents(base, key);
      if (res.ok) {
        const events = res.data ?? [];
        updateConnector(c.id, { lastSync: new Date().toISOString(), syncedCount: events.length });
        try {
          window.dispatchEvent(
            new CustomEvent(CALENDAR_EVENTS_EVENT, { detail: { source: 'calcom', events } })
          );
        } catch { /* noop */ }
        toast.success(`Cal.com: ${res.message}`);
      } else {
        toast.error(`Cal.com: ${res.message}`);
      }
      return;
    }
    updateConnector(c.id, { lastSync: new Date().toISOString(), syncedCount: (c.syncedCount ?? 0) + 1 });
    toast.success(`Sincronización iniciada con ${c.label}.`);
  }, [updateConnector]);

  const testCalcomConnection = useCallback(async (c: ExternalCalendar) => {
    const base = (c.url ?? '').trim() || CALCOM_DEFAULT_BASE;
    const key = (c.apiKey ?? '').trim();
    if (!key) {
      toast.error('Añade tu API key de Cal.com para probar la conexión.');
      return;
    }
    toast.info('Probando conexión con Cal.com…');
    const res = await testCalcom(base, key);
    if (res.ok) toast.success(res.message);
    else toast.warning(res.message);
  }, []);

  // Importar archivo .ics
  const handleImport = useCallback(async () => {
    if (!importFile) {
      toast.error('Selecciona un archivo .ics');
      return;
    }
    setLoadingImport(true);
    try {
      const texto = await importFile.text();
      const { leerIcs } = await import('@/lib/calendario/ics');
      const items = leerIcs(texto);
      if (items.length === 0) {
        toast.error('El archivo no contiene eventos válidos');
        return;
      }
      for (const item of items) {
        addItem({
          ...item,
          layer: 'externa',
          visibility: 'privado',
          sourceRef: `import-${Date.now()}`,
          tags: [...(item.tags ?? []), 'importado'],
        });
      }
      try {
        window.dispatchEvent(new CustomEvent(IMPORT_EVENT, { detail: { count: items.length } }));
      } catch { /* noop */ }
      toast.success(`${items.length} evento${items.length !== 1 ? 's' : ''} importado${items.length !== 1 ? 's' : ''}`);
      setImportDialogOpen(false);
      setImportFile(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al importar');
    } finally {
      setLoadingImport(false);
    }
  }, [importFile, addItem]);

  // Suscribirse por URL
  const handleSubscribe = useCallback(async () => {
    const url = subscribeUrl.trim();
    const nombre = subscribeNombre.trim() || 'Calendario suscrito';
    if (!url) {
      toast.error('Introduce una URL .ics o webcal://');
      return;
    }
    if (!url.startsWith('https://') && !url.startsWith('webcal://')) {
      toast.error('Solo se permiten URLs https:// o webcal://');
      return;
    }
    setLoadingSubscribe(true);
    try {
      const sub = agregarSuscripcion(nombre, url, { color: subscribeColor, frecuenciaRefresh: subscribeFrecuencia });
      setSuscripciones(cargarSuscripciones());
      toast.success(`Suscrito a "${sub.nombre}"`);
      setSubscribeDialogOpen(false);
      setSubscribeUrl('');
      setSubscribeNombre('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al suscribir');
    } finally {
      setLoadingSubscribe(false);
    }
  }, [subscribeUrl, subscribeNombre, subscribeColor, subscribeFrecuencia]);

  // Refrescar suscripción
  const refrescarSuscripcion = useCallback(async (id: string) => {
    setRefrescandoSubId(id);
    try {
      const sub = cargarSuscripciones().find((s) => s.id === id);
      if (!sub) return;
      const { leerSuscripcion } = await import('@/lib/calendario/suscripciones');
      const resultado = await leerSuscripcion(sub);
      if (resultado.error) {
        toast.error(`Error: ${resultado.error}`);
        return;
      }
      for (const item of resultado.items) {
        addItem(item);
      }
      toast.success(`${resultado.items.length} evento${resultado.items.length !== 1 ? 's' : ''} actualizado${resultado.items.length !== 1 ? 's' : ''}`);
      setSuscripciones(cargarSuscripciones());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al refrescar');
    } finally {
      setRefrescandoSubId(null);
    }
  }, [addItem]);

  // Eliminar suscripción
  const quitarSuscripcion = useCallback((id: string) => {
    if (eliminarSuscripcion(id)) {
      setSuscripciones(cargarSuscripciones());
      toast.success('Suscripción eliminada');
    }
  }, []);

  // Exportar mi calendario
  const handleExport = useCallback(async () => {
    setLoadingExport(true);
    try {
      const { items } = useCalendar();
      const propios = items.filter((it) => it.layer !== 'externa');
      if (propios.length === 0) {
        toast.info('No hay eventos propios para exportar');
        return;
      }
      const ics = escribirIcs(propios, 'Mi calendario StarSeed');
      const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `starseed-calendario-${new Date().toISOString().slice(0, 10)}.ics`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`${propios.length} evento${propios.length !== 1 ? 's' : ''} exportado${propios.length !== 1 ? 's' : ''}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al exportar');
    } finally {
      setLoadingExport(false);
    }
  }, []);

  const active = connectors.filter((c) => c.enabled);

  return (
    <Card className="liquid-glass-panel border-white/10">
      <CardContent className="p-4 space-y-4">
        {/* Header con acciones principales */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider">
              Conectores y suscripciones de calendario
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Conecta servicios (OAuth/CalDAV), importa archivos .ics, suscríbete por URL o exporta tu calendario.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="border-emerald-500/40 text-emerald-300">
              {active.length} conectado{active.length === 1 ? '' : 's'}
            </Badge>
            <Badge variant="outline" className="border-indigo-500/40 text-indigo-300">
              {suscripciones.filter((s) => s.habilitada).length} suscrito{suscripciones.filter((s) => s.habilitada).length === 1 ? '' : 's'}
            </Badge>
          </div>
        </div>

        {/* Botones de acción: Importar, Suscribirse, Exportar */}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[11px]"
            onClick={() => setImportDialogOpen(true)}
            disabled={loadingImport}
          >
            <Upload className="w-3 h-3 mr-1" />
            Importar .ics
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[11px]"
            onClick={() => setSubscribeDialogOpen(true)}
            disabled={loadingSubscribe}
          >
            <Link2 className="w-3 h-3 mr-1" />
            Suscribirse por URL
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[11px]"
            onClick={handleExport}
            disabled={loadingExport}
          >
            <Download className="w-3 h-3 mr-1" />
            Exportar mi calendario (.ics)
          </Button>
        </div>

        {/* Lista de suscripciones */}
        {suscripciones.length > 0 && (
          <div className="border-t border-white/10 pt-4">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              Suscripciones .ics ({suscripciones.filter((s) => s.habilitada).length} activas)
            </h4>
            <div className="space-y-2">
              {suscripciones.map((sub) => (
                <div
                  key={sub.id}
                  className={cn(
                    'rounded-xl border p-3 transition-all space-y-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2',
                    sub.habilitada ? 'border-indigo-500/30 bg-indigo-500/[0.04]' : 'border-white/10 bg-white/[0.02] opacity-60'
                  )}
                >
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <div
                      className="p-1.5 rounded-lg bg-white/5 shrink-0"
                      style={{ color: sub.color, backgroundColor: sub.color + '20' }}
                    >
                      <LinkIcon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h5 className="text-xs font-bold" style={{ color: sub.color }}>{sub.nombre}</h5>
                        <Badge variant="outline" className="h-4 text-[9px] px-1.5" style={{ borderColor: sub.color, color: sub.color }}>
                          {sub.habilitada ? 'Activa' : 'Pausada'}
                        </Badge>
                        {sub.error && (
                          <Badge variant="destructive" className="h-4 text-[9px] px-1.5">
                            <AlertCircle className="w-2.5 h-2.5 mr-0.5" />
                            Error
                          </Badge>
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground truncate font-mono">{sub.url}</p>
                      <div className="flex items-center gap-3 text-[10px] text-muted-foreground mt-1">
                        <span>Refresco: {sub.frecuenciaRefresh === 'manual' ? 'Manual' : `cada ${sub.frecuenciaRefresh}`}</span>
                        {sub.ultimaLectura && (
                          <span>Última: {new Date(sub.ultimaLectura).toLocaleString()}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Switch
                      checked={sub.habilitada}
                      onCheckedChange={() => {
                        const updated = alternarSuscripcion(sub.id);
                        if (updated) setSuscripciones(cargarSuscripciones());
                      }}
                      disabled={refrescandoSubId === sub.id}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-[10px]"
                      onClick={() => refrescarSuscripcion(sub.id)}
                      disabled={refrescandoSubId === sub.id || !sub.habilitada}
                      title="Refrescar ahora"
                    >
                      {refrescandoSubId === sub.id ? (
                        <RefreshCw className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-[10px] text-destructive hover:text-destructive"
                      onClick={() => quitarSuscripcion(sub.id)}
                      disabled={refrescandoSubId === sub.id}
                      title="Eliminar suscripción"
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Conectores de servicios (OAuth, CalDAV, API key) */}
        <div className="border-t border-white/10 pt-4">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
            Servicios conectados
          </h4>
          <div className="grid sm:grid-cols-2 gap-2">
            {connectors.map((c) => {
              const Icon = c.icon;
              const config = checkOAuthConfig(c);
              const puedeConectar = config.ok || c.authKind !== 'oauth';
              return (
                <div
                  key={c.id}
                  className={cn(
                    'rounded-xl border p-3 transition-all space-y-2',
                    c.enabled ? 'border-emerald-500/30 bg-emerald-500/[0.04]' : 'border-white/10 bg-white/[0.02] opacity-90'
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div className="p-1.5 rounded-lg bg-white/5 shrink-0" style={{ color: c.color }}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold" style={{ color: c.color }}>{c.label}</h4>
                        <Switch
                          checked={c.enabled}
                          onCheckedChange={() => toggleConnector(c)}
                          disabled={!puedeConectar && !c.enabled}
                        />
                      </div>
                      <p className="text-[10px] text-muted-foreground">{c.description}</p>
                      {!puedeConectar && !c.enabled && c.requiere && c.requiere.length > 0 && (
                        <div className="mt-1.5 flex items-center gap-1 text-[10px] text-amber-300">
                          <AlertCircle className="w-2.5 h-2.5" />
                          <span>Faltan: {c.requiere.join(', ')}</span>
                        </div>
                      )}
                      {c.enabled && config.ok && c.requiere && c.requiere.length > 0 && (
                        <div className="mt-1.5 flex items-center gap-1 text-[10px] text-emerald-300">
                          <CheckCircle className="w-2.5 h-2.5" />
                          <span>Configurado correctamente</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {c.enabled && (
                    <div className="space-y-1.5 pl-7">
                      {c.authKind === 'ics-url' && (
                        <Input
                          placeholder="https://...ics"
                          value={c.url ?? ''}
                          onChange={(e) => updateConnector(c.id, { url: e.target.value })}
                          className="h-7 text-[11px] font-mono"
                        />
                      )}
                      {c.authKind === 'caldav' && (
                        <Input
                          placeholder="https://servidor/dav/calendars/usuario/"
                          value={c.url ?? ''}
                          onChange={(e) => updateConnector(c.id, { url: e.target.value })}
                          className="h-7 text-[11px] font-mono"
                        />
                      )}
                      {c.authKind === 'app-password' && (
                        <Input
                          placeholder="App-specific password"
                          value={c.account ?? ''}
                          onChange={(e) => updateConnector(c.id, { account: e.target.value })}
                          className="h-7 text-[11px]"
                          type="password"
                        />
                      )}
                      {c.authKind === 'oauth' && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-[10px] w-full"
                          onClick={() => {
                            if (!config.ok) {
                              toast.error(`Faltan variables: ${config.faltantes.join(', ')}`);
                              return;
                            }
                            toast.info(`Abriendo flujo OAuth con ${c.label}...`);
                          }}
                          disabled={!config.ok}
                        >
                          <ExternalLink className="w-3 h-3 mr-1" />
                          Iniciar OAuth con {c.label}
                        </Button>
                      )}
                      {c.authKind === 'api-key' && (
                        <>
                          <Input
                            placeholder={CALCOM_DEFAULT_BASE}
                            value={c.url ?? ''}
                            onChange={(e) => updateConnector(c.id, { url: e.target.value })}
                            className="h-7 text-[11px] font-mono"
                          />
                          <Input
                            placeholder="API key de Cal.com (Bearer)"
                            value={c.apiKey ?? ''}
                            onChange={(e) => updateConnector(c.id, { apiKey: e.target.value })}
                            className="h-7 text-[11px] font-mono"
                            type="password"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-[10px] w-full"
                            onClick={() => testCalcomConnection(c)}
                          >
                            <Zap className="w-3 h-3 mr-1" />
                            Probar conexión
                          </Button>
                        </>
                      )}
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="text-muted-foreground">
                          {c.lastSync ? `Último sync: ${c.lastSync.slice(0, 16)}` : 'Sin sync aún'}
                          {c.syncedCount ? ` · ${c.syncedCount} eventos` : ''}
                        </span>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 text-[10px]"
                          onClick={() => syncConnector(c)}
                        >
                          <RefreshCw className="w-3 h-3 mr-1" />
                          Sincronizar
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Dialog: Importar .ics */}
        {importDialogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setImportDialogOpen(false)}>
            <Card className="w-full max-w-md p-4 space-y-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="font-bold">Importar archivo .ics</h3>
                <Button variant="ghost" size="icon" onClick={() => setImportDialogOpen(false)}><ExternalLink className="w-4 h-4" /></Button>
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Archivo .ics</Label>
                <Input
                  type="file"
                  accept=".ics,text/calendar"
                  onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
                  className="h-8 text-[11px]"
                />
                {importFile && (
                  <p className="text-[11px] text-muted-foreground">{importFile.name} ({Math.round(importFile.size / 1024)} KB)</p>
                )}
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setImportDialogOpen(false)}>Cancelar</Button>
                <Button size="sm" onClick={handleImport} disabled={loadingImport || !importFile}>
                  {loadingImport ? 'Importando…' : 'Importar'}
                </Button>
              </div>
            </Card>
          </div>
        )}

        {/* Dialog: Suscribirse por URL */}
        {subscribeDialogOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50" onClick={() => setSubscribeDialogOpen(false)}>
            <Card className="w-full max-w-md p-4 space-y-4" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between">
                <h3 className="font-bold">Suscribirse por URL</h3>
                <Button variant="ghost" size="icon" onClick={() => setSubscribeDialogOpen(false)}><ExternalLink className="w-4 h-4" /></Button>
              </div>
              <div className="space-y-3">
                <div>
                  <Label className="text-xs">URL del calendario (.ics o webcal://)</Label>
                  <Input
                    value={subscribeUrl}
                    onChange={(e) => setSubscribeUrl(e.target.value)}
                    placeholder="https://example.com/calendario.ics"
                    className="h-8 text-[11px] font-mono"
                  />
                </div>
                <div>
                  <Label className="text-xs">Nombre</Label>
                  <Input
                    value={subscribeNombre}
                    onChange={(e) => setSubscribeNombre(e.target.value)}
                    placeholder="Mi calendario suscrito"
                    className="h-8 text-[11px]"
                  />
                </div>
                <div>
                  <Label className="text-xs">Color</Label>
                  <Select value={subscribeColor} onValueChange={setSubscribeColor}>
                    <SelectTrigger className="h-8 text-[11px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {['#a78bfa', '#4285F4', '#ea4335', '#fbbc04', '#34a853', '#22c55e', '#f97316', '#ec4899', '#06b6d4', '#8b5cf6'].map((col) => (
                        <SelectItem key={col} value={col}>
                          <div className="flex items-center gap-2">
                            <div className="w-3 h-3 rounded" style={{ backgroundColor: col }} />
                            {col}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs">Frecuencia de refresco</Label>
                  <Select value={subscribeFrecuencia} onValueChange={(v) => setSubscribeFrecuencia(v as 'manual' | '1h' | '6h' | '12h' | '24h')}>
                    <SelectTrigger className="h-8 text-[11px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="manual">Manual (bajo demanda)</SelectItem>
                      <SelectItem value="1h">Cada 1 hora</SelectItem>
                      <SelectItem value="6h">Cada 6 horas</SelectItem>
                      <SelectItem value="12h">Cada 12 horas</SelectItem>
                      <SelectItem value="24h">Cada 24 horas</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => setSubscribeDialogOpen(false)}>Cancelar</Button>
                <Button size="sm" onClick={handleSubscribe} disabled={loadingSubscribe || !subscribeUrl.trim()}>
                  {loadingSubscribe ? 'Suscribiendo…' : 'Suscribirse'}
                </Button>
              </div>
            </Card>
          </div>
        )}
      </CardContent>
    </Card>
  );
}