"use client";

/**
 * NeuronasPanel — pilar NEURONAS del Cerebro (SOP §6 y §6b · Adenda 63).
 *
 * Cada dispositivo conectado al perfil es una NEURONA: cerebro Y servidor de la
 * red personal del usuario. Este panel:
 *   · Lista las neuronas de la cuenta con PRESENCIA en tiempo real: canal
 *     Supabase presence `neurons:<userId>` (clave = id de neurona) + el
 *     heartbeat existente de `neuron_devices` (src/lib/neurons/neurons.ts)
 *     como respaldo cuando la presencia no está disponible.
 *   · Nombre editable, tipo autodetectado (userAgent), en línea/último visto,
 *     este-dispositivo destacado.
 *   · AJUSTES por neurona persistidos en `starseed.neurons.prefs.v1`
 *     (settingsFor/setNeuronSettings): solicitudes de archivos (respetado por
 *     FileRequestListener), control de pantalla por voz, escucha de fondo de
 *     Aurora, sincronización automática (permiso `sync` existente), rol
 *     (cerebro | servidor | ambos) y notas.
 *   · Acciones: renombrar, olvidar, "Solicitar archivo a esta neurona"
 *     (broadcast 'file-request' del canal de cuenta, mismo flujo que el
 *     selector universal de archivos).
 *   · CasaOS por neurona (SOP §6b): URL del panel, probar (HEAD no-cors 4s),
 *     abrir/embeber, guía de instalación, apps recomendadas y vínculo como
 *     servidor de memoria del cerebro activo (brain_servers + link "storage").
 *
 * SSR-safe y defensivo: sin sesión degrada a "solo este dispositivo"; ningún
 * fallo de red rompe la UI.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { NeuronModelsPanel } from "@/components/neurons/neuron-models-panel";
import { AparatosEnVivo } from "@/components/neurons/aparatos-en-vivo";
import { SesionesOtrasApps } from "@/components/neurons/sesiones-otras-apps";
import { VistaCerebroOrganos } from "@/components/cerebro/vista-cerebro-organos";
import { OrganosPanel } from "@/components/cerebro/organos-panel";
import NeuronasLista from "@/components/cerebro/neuronas-lista";
import NeuronasAmbitos from "@/components/cerebro/neuronas-ambitos";
import { SeccionesAcomodables, type SeccionAcomodable } from "@/components/organizar/secciones-acomodables";
import { ListaOrdenable } from "@/components/organizar/lista-ordenable";
import { FilaAjuste, ControlSegmentado } from "@/components/organizar/fila-ajuste";
import { MenuMas, EtiquetaEstado, type AccionTarjeta } from "@/components/organizar/tarjeta-aparato";
import { Plegable } from "@/components/organizar/plegable";
import { cargarNodosDeCuenta } from "@/lib/cerebros/nodos-cuenta";
import type { NodoFuente } from "@/lib/cerebros/ambitos-neuronas";
import { neuronDeviceSyncId } from "@/lib/network/identidad-dispositivo";
import {
   EVENTO_ORGANOS_CEREBRO,
   guardarOrganos,
   leerOrganosGuardados,
   type OrganoCerebro,
} from "@/lib/cerebros/organos";
import type { Brain as BrainModel } from "@/lib/brains/brains";
import { ListaVinculos, PanelVinculo } from "@/components/network/panel-vinculo";
import { usePresenciaNeuronas } from "@/lib/neurons/presencia";
import {
   ensureThisNeuron,
   listNeurons,
   removeNeuron,
   setNeuronName,
<<<<<<< HEAD
   cambiarNeuronaDeEsteAparato,
=======
>>>>>>> 4fe83d36e (salvavidas · COL1012J: trabajo del agente antes de las puertas (tsc / vitest))
   setNeuronSettings,
   setPermission,
   settingsFor,
   summarizeNeurons,
   isHermesLinked,
   linkHermesToNeuron,
   setNeuronHermioneSync,
   neuronHermioneSyncEnabled,
   NEURON_EVENT,
   type Neuron,
   type NeuronKind,
   type NeuronRole,
   type NeuronSettings,
<<<<<<< HEAD
} from "@/lib/neurons/neurons";
import { getPerfMode, setPerfMode, type PerfMode } from "@/lib/perf/device-tier";
import { botonesNeurona, estimarDesdeNavegador, comandoInstalar, SenalesNavegador, soDesdeAgente, type NeuronaColmena, type Boton, type SO, type ContenedorNodo } from "@/lib/metagenesis/colmena";
=======
 } from "@/lib/neurons/neurons";
import { botonesNeurona, estimarDesdeNavegador, comandoInstalar, SenalesNavegador, soDesdeAgente } from "@/lib/metagenesis/colmena";
>>>>>>> 4fe83d36e (salvavidas · COL1012J: trabajo del agente antes de las puertas (tsc / vitest))
import { useHermioneStatus } from "@/lib/aurora/hermione-autosync";
import { sendAccountBroadcast } from "@/lib/sync/realtime-sync";
import { deviceId as syncDeviceId } from "@/lib/sync/entity-state";
import { saveServer, linkServer } from "@/lib/brains/servers";
import { ConnectivityConfigPanel } from "@/components/connectivity/connectivity-config-panel";
import InsomneFicha from "@/components/cerebro/insomne-ficha";
import { FichaNeurona } from "@/components/neuronas/ficha-neurona/ficha-neurona";
import { SeccionPermisos } from "@/components/neuronas/ficha-neurona/seccion-permisos";
import { SeccionPapelRed } from "@/components/neuronas/ficha-neurona/seccion-papel-red";
import { SeccionSalud } from "@/components/neuronas/ficha-neurona/seccion-salud";
import { normalizeConnectivityConfig } from "@/ai/astraura/mesh";
import { botonesNeurona, estimarDesdeNavegador, comandoInstalar, SenalesNavegador, soDesdeAgente } from "@/lib/metagenesis/colmena";
import {
<<<<<<< HEAD
   Battery,
=======
>>>>>>> 4fe83d36e (salvavidas · COL1012J: trabajo del agente antes de las puertas (tsc / vitest))
   Monitor,
   Laptop,
   Smartphone,
   Tablet,
   Server,
   Cpu,
   Network,
   RefreshCw,
   Radio,
   Pencil,
   Check,
   Trash2,
   Loader2,
   FileDown,
   Send,
   HardDrive,
   ExternalLink,
   Link2,
   ChevronDown,
   PanelTop,
   Mic,
   MousePointerClick,
   FolderSync,
   StickyNote,
   Brain,
   Sparkles,
   Library,
   Globe,
<<<<<<< HEAD
   Zap,
   Leaf,
   Settings2,
=======
>>>>>>> 4fe83d36e (salvavidas · COL1012J: trabajo del agente antes de las puertas (tsc / vitest))
} from "lucide-react";

/* ─────────────────────────── Constantes de UI ─────────────────────────── */

const KIND_ICONS: Record<NeuronKind, typeof Monitor> = {
  desktop: Monitor,
  laptop: Laptop,
  mobile: Smartphone,
  tablet: Tablet,
  server: Server,
  other: Cpu,
};

const KIND_LABELS: Record<NeuronKind, string> = {
  desktop: "Escritorio",
  laptop: "Portátil",
  mobile: "Móvil",
  tablet: "Tableta",
  server: "Servidor",
  other: "Dispositivo",
};

const ROLES: { id: NeuronRole; label: string; hint: string }[] = [
  { id: "cerebro", label: "Cerebro", hint: "Cómputo y contexto (IA local, sentidos)" },
  { id: "servidor", label: "Servidor", hint: "Almacén y servicios (archivos, memorias)" },
  { id: "ambos", label: "Ambos", hint: "Cerebro + servidor (predeterminado)" },
];

/** Apps recomendadas de la App Store de CasaOS y su PARA QUÉ en StarSeed. */
const CASAOS_APPS: { name: string; why: string }[] = [
  { name: "Files", why: "Explorador de archivos del servidor: almacén directo para cerebros y memorias." },
  { name: "Nextcloud", why: "Nube personal completa: documentos, respaldo y sincronización soberana." },
  { name: "Syncthing", why: "Sincroniza folders de memorias entre neuronas sin nube central (P2P)." },
  { name: "Jellyfin", why: "Servidor multimedia: tu biblioteca de audio/vídeo servida a todas las neuronas." },
  { name: "Ollama", why: "Motor de IA local para Astraura: Aurora usa modelos abiertos desde esta neurona." },
  { name: "AdGuard Home", why: "Escudo de red: bloquea rastreadores y anuncios en toda tu red doméstica." },
];

const CASAOS_INSTALL_CMD = "curl -fsSL https://get.casaos.io | sudo bash";

const CASAOS_STEPS: string[] = [
  "En el dispositivo (Linux: Debian/Ubuntu, Raspberry Pi…), abre una terminal. CasaOS no corre en iOS/Android ni dentro del navegador: se instala EN el equipo.",
  `Ejecuta el instalador oficial: ${CASAOS_INSTALL_CMD}`,
  "Espera a que instale Docker y el panel (unos minutos). Al terminar mostrará la dirección de acceso.",
  "Abre http://<ip-del-dispositivo> (puerto 80 por defecto) desde cualquier neurona y crea tu cuenta local.",
  "Pega esa URL aquí y pulsa «Probar». Desde la App Store de CasaOS instala las apps recomendadas de abajo.",
];

/* ─────────────────────────── Utilidades ─────────────────────────── */

function timeAgo(iso?: string): string {
  if (!iso) return "sin registro";
  const ms = Date.now() - Date.parse(iso);
  if (!Number.isFinite(ms) || ms < 45_000) return "ahora mismo";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `hace ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.floor(h / 24);
  return `hace ${d} día${d === 1 ? "" : "s"}`;
}

/** Sonda CasaOS: HEAD con no-cors y timeout 4 s. Resolver (aunque sea opaco) ⇒ alcanzable. */
async function probeCasaOs(url: string): Promise<boolean> {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    await fetch(url, { method: "HEAD", mode: "no-cors", signal: ctrl.signal, cache: "no-store" });
    clearTimeout(t);
    return true;
  } catch {
    return false;
  }
}

function normalizeCasaUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  return /^https?:\/\//i.test(v) ? v : `http://${v}`;
}

/* ═══════════════════════════ Panel principal ═══════════════════════════ */

export default function NeuronasPanel({
  brainId,
  brainName,
  cerebros = [],
}: {
  brainId?: string | null;
  brainName?: string;
  cerebros?: BrainModel[];
}) {
  const [neurons, setNeurons] = useState<Neuron[]>([]);
  const [loading, setLoading] = useState(true);
  // CER1128-DISEÑO · abrir una sección desde fuera (p. ej. «Ajustes» de una tarjeta abre «Ajustes de cada neurona»).
  const [abrirSeccion, setAbrirSeccion] = useState<{ id: string; n: number } | null>(null);
  const [enfoqueFicha, setEnfoqueFicha] = useState(0);
  const [organos, setOrganos] = useState<OrganoCerebro[]>([]);
  const [fichaElegidaId, setFichaElegidaId] = useState<string | null>(null);
  // CER1128C · nodos reales de la cuenta (cerebros propios y compartidos); null = no se pudieron leer.
  const [fuenteNodos, setFuenteNodos] = useState<{ nodos: NodoFuente[] | null; yo: string | null }>({ nodos: null, yo: null });
  useEffect(() => {
    let vivo = true;
    void cargarNodosDeCuenta().then((r) => { if (vivo) setFuenteNodos(r); });
    return () => { vivo = false; };
  }, []);
  // (2026-10-09) Presencia en vivo GLOBAL (todos los medios de la cuenta, desde que abren el OS),
  // en vez del canal que solo existía mientras este panel estaba abierto.
  const presencia = usePresenciaNeuronas();
  const liveIds = new Set(presencia.medios.map((m) => m.n));
  const presenceOk = presencia.conectado;

  useEffect(() => {
    setOrganos(leerOrganosGuardados());
    const h = () => setOrganos(leerOrganosGuardados());
    window.addEventListener(EVENTO_ORGANOS_CEREBRO, h);
    return () => window.removeEventListener(EVENTO_ORGANOS_CEREBRO, h);
  }, []);

  const actualizarOrganos = useCallback((next: OrganoCerebro[]) => {
    setOrganos(next);
    guardarOrganos(next);
  }, []);

  const refresh = useCallback(async (fresco = false) => {
    try {
      await ensureThisNeuron();
      const list = await listNeurons(fresco ? { fresco: true } : undefined);
      setNeurons(list);
    } catch { /* defensivo: nunca romper el panel */ }
    setLoading(false);
  }, []);

  // CER1128A · acciones de las tarjetas: renombrar la neurona y mover/desvincular ESTE aparato.
  const renombrarNeurona = useCallback(async (id: string, nombre: string) => {
    const r = await setNeuronName(id, nombre);
    if (r.ok) toast.success(`Neurona renombrada a «${nombre}».`);
    else toast.message(`«${nombre}» queda pendiente de sincronizar y se reintenta sola.`);
    void refresh(true);
  }, [refresh]);
  const moverEsteAparato = useCallback(async (destino: string | null) => {
    const r = await cambiarNeuronaDeEsteAparato(destino);
    if (r.ok) toast.success(destino ? "Este aparato se movió a la otra neurona." : "Este aparato tiene ya su neurona propia.");
    else toast.error("No se pudo mover este aparato. No se ha cambiado nada.");
    void refresh(true);
  }, [refresh]);
  const esteAparatoId = neuronDeviceSyncId() || undefined;

  // CER1128-DISEÑO · «Ajustes» desde cualquier tarjeta, el mapa de órganos o las otras apps: abre la sección,
  // despliega los ajustes de esa neurona y la lleva a la vista.
  const abrirAjustesNeurona = useCallback((id: string) => {
    setFichaElegidaId(id);
    setEnfoqueFicha((v) => v + 1);
    setAbrirSeccion((prev) => ({ id: "ajustes", n: (prev?.n ?? 0) + 1 }));
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  /* Cambios locales (nombre/permisos/ajustes) → refresco con debounce. */
  useEffect(() => {
    if (typeof window === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const onEvent = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 500);
    };
    window.addEventListener(NEURON_EVENT, onEvent);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(NEURON_EVENT, onEvent);
    };
  }, [refresh]);

  /* Refresco periódico suave del "último visto" (solo con pestaña visible). */
  useEffect(() => {
    const t = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      void refresh();
    }, 90_000);
    return () => clearInterval(t);
  }, [refresh]);

  // CER1128-DISEÑO · elementos ordenables de «Ajustes de cada neurona» (nombre, estado, última vez, sistema).
  const elementosNeuronas = neurons.map((n) => {
    const vivo = n.online || liveIds.has(n.id);
    const visto = n.last_seen_at ? Date.parse(n.last_seen_at) : NaN;
    return {
      id: n.id,
      nombre: n.name,
      estado: n.isThisDevice ? 0 : vivo ? 1 : 2,
      visto: Number.isFinite(visto) ? visto : undefined,
      sistema: n.capabilities?.platform || KIND_LABELS[n.kind],
      buscar: `${KIND_LABELS[n.kind] ?? ""} ${n.capabilities?.browser ?? ""}`,
      neurona: n,
      vivo,
    };
  });
  const enLinea = elementosNeuronas.filter((e) => e.vivo).length;

  const secciones: SeccionAcomodable[] = [
    {
      id: "mias",
      titulo: "Mis neuronas y sus aparatos",
      descripcion: "Busca, ordena, renombra, mueve este aparato de neurona o archiva las repetidas.",
      icono: <Network className="h-4 w-4 text-emerald-300" />,
      contador: neurons.length || undefined,
      contenido:
        neurons.length > 0 ? (
          <NeuronasLista
            neuronas={neurons}
            onAbrirFicha={abrirAjustesNeurona}
            onApagarPermisos={(ids) => {
              for (const id of ids) {
                (["compute", "storage", "sync", "agent", "senses", "wake"] as const).forEach((k) => setPermission(id, k, false));
              }
              toast.success(`Permisos apagados en ${ids.length} neurona(s).`);
              void refresh(true);
            }}
            onArchivar={(ids) => {
              void Promise.all(ids.map((id) => removeNeuron(id))).then(() => {
                toast.success(`${ids.length} neurona(s) archivadas de la lista.`);
                void refresh(true);
              });
            }}
            onFusionar={(ids) => {
              setAbrirSeccion((prev) => ({ id: "envivo", n: (prev?.n ?? 0) + 1 }));
              toast.info(`Usa «Fusionar en una» en «Aparatos en vivo» para unificar ${ids.length} neuronas.`);
            }}
            esteAparatoId={esteAparatoId}
            onRenombrar={renombrarNeurona}
            onDesvincularEste={() => moverEsteAparato(null)}
            onMoverEste={(destino) => moverEsteAparato(destino)}
          />
        ) : (
          <EstadoNeuronasVacio cargando={loading} />
        ),
    },
    {
      id: "ambitos",
      titulo: "Nodos privados y públicos",
      descripcion: "Tus nodos privados y las neuronas públicas que administras o de las que formas parte.",
      icono: <Globe className="h-4 w-4 text-cyan-300" />,
      contenido: (
        <NeuronasAmbitos
          neuronas={neurons}
          nodos={fuenteNodos.nodos}
          yo={fuenteNodos.yo}
          esteAparatoId={esteAparatoId}
          onAbrirFicha={abrirAjustesNeurona}
          onRenombrar={renombrarNeurona}
          onDesvincularEste={() => moverEsteAparato(null)}
          onMoverEste={(destino) => moverEsteAparato(destino)}
          ocultarMias
          onAbrirNodo={(id) => { window.location.assign(`/cerebro?brain=${encodeURIComponent(id)}`); }}
        />
      ),
    },
    {
      id: "ajustes",
      titulo: "Ajustes de cada neurona",
      descripcion: "Permisos, sincronización, rol, rendimiento, conectividad, CasaOS y contenedor de agentes.",
      icono: <Settings2 className="h-4 w-4 text-white/70" />,
      contador: neurons.length || undefined,
      contenido:
        neurons.length > 0 ? (
          <ListaOrdenable
            elementos={elementosNeuronas}
            criterioInicial="estado"
            textosCriterio={{ estado: "Estado (esta primero)" }}
            etiqueta="Ajustes de cada neurona"
            clave="starseed.cerebro.neuronas.ajustes.orden.v1"
            umbralControles={3}
            pintar={(e) => (
              <NeuronCard
                neuron={e.neurona}
                live={e.vivo}
                brainId={brainId ?? null}
                brainName={brainName}
                onChanged={refresh}
                enfoque={fichaElegidaId === e.id ? enfoqueFicha : 0}
              />
            )}
          />
        ) : (
          <EstadoNeuronasVacio cargando={loading} />
        ),
    },
    {
      id: "envivo",
      titulo: "Aparatos en vivo",
      descripcion: "Estado, medios y señales de cada aparato; fusiona las neuronas repetidas.",
      icono: <Radio className="h-4 w-4 text-emerald-300" />,
      abiertaPorDefecto: false,
      contenido:
        neurons.length > 0 ? (
          <AparatosEnVivo
            neuronas={neurons}
            onCambio={() => {
              // Ya y otra vez a los 4 s: justo tras fusionar, la sesión y la red aún están ocupadas.
              void refresh(true);
              setTimeout(() => void refresh(true), 4000);
            }}
          />
        ) : (
          <EstadoNeuronasVacio cargando={loading} />
        ),
    },
    {
      id: "vinculos",
      titulo: "Vinculadas y activas",
      descripcion: "La mejor vía y la latencia de cada neurona vinculada, también de otras cuentas.",
      icono: <Link2 className="h-4 w-4 text-sky-300" />,
      abiertaPorDefecto: false,
      montarAlAbrir: true,
      contenido: (
        <ListaVinculos nota="Las de tu cuenta tienen además sus vías en «Ajustes de cada neurona». Las de otras cuentas vinculadas (públicas o no) solo salen aquí." />
      ),
    },
    {
      id: "organos",
      titulo: "Órganos en 2D, 3D y 4D",
      descripcion: "Visualizador vivo de cerebros, órganos, neuronas y agentes. Toca una neurona para abrir sus ajustes.",
      icono: <Brain className="h-4 w-4 text-fuchsia-300" />,
      abiertaPorDefecto: false,
      montarAlAbrir: true,
      contenido: (
        <VistaCerebroOrganos organos={organos} neuronas={neurons} cerebros={cerebros} onElegirNeurona={abrirAjustesNeurona} />
      ),
    },
    {
      id: "organizacion",
      titulo: "Organizar órganos y nodos",
      descripcion: "Agrupa neuronas en órganos y decide qué nodos son privados o públicos.",
      icono: <Cpu className="h-4 w-4 text-amber-300" />,
      abiertaPorDefecto: false,
      montarAlAbrir: true,
      contenido: <OrganosPanel organos={organos} onChange={actualizarOrganos} neuronas={neurons} cerebros={cerebros} />,
    },
    {
      id: "modelos",
      titulo: "Modelos e IA local",
      descripcion: "Capacidades de hardware de este aparato y los modelos recomendados.",
      icono: <Sparkles className="h-4 w-4 text-violet-300" />,
      abiertaPorDefecto: false,
      montarAlAbrir: true,
      contenido: <NeuronModelsPanel embedded />,
    },
    {
      id: "apps",
      titulo: "Sesiones de otras apps",
      descripcion: "Audiomorphic, Omnifrecuencias y demás apps abiertas en cada aparato.",
      icono: <PanelTop className="h-4 w-4 text-cyan-300" />,
      abiertaPorDefecto: false,
      montarAlAbrir: true,
      contenido: <SesionesOtrasApps neuronas={neurons} onAbrirNeurona={abrirAjustesNeurona} />,
    },
  ];

  return (
    <div className="mx-auto w-full min-w-0 max-w-5xl space-y-4">
      {/* ── Cabecera: qué es, resumen real y estado de la presencia ── */}
      <header className="rounded-2xl border border-emerald-400/20 bg-gradient-to-br from-emerald-500/[0.07] via-black/20 to-cyan-500/[0.05] p-4">
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-emerald-400/25 bg-emerald-500/10" aria-hidden>
            <Network className="h-5 w-5 text-emerald-300" />
          </span>
          <div className="min-w-0 flex-1 basis-60">
            <h3 className="text-base font-semibold text-emerald-50">Neuronas — tus dispositivos</h3>
            <p className="mt-0.5 text-xs leading-relaxed text-white/55">
              Cada aparato de tu perfil es una neurona: <strong>cerebro y servidor</strong> de tu red. Organiza aquí sus
              aparatos, nodos, permisos y servidores.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <HermioneStatusBadge />
            <Badge
              variant="outline"
              className={cn(
                "gap-1 text-[10px]",
                presenceOk ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200" : "border-amber-400/30 bg-amber-500/5 text-amber-200/90",
              )}
            >
              <Radio className={cn("h-3 w-3", presenceOk && "motion-safe:animate-pulse")} aria-hidden />
              {presenceOk ? "Presencia en vivo" : "Latido cada 5 min"}
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              className="h-10 min-w-10 cursor-pointer px-2 [@media(pointer:coarse)]:h-11"
              onClick={() => void refresh(true)}
              disabled={loading}
              title="Refrescar neuronas"
            >
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin motion-reduce:animate-none")} aria-hidden />
              <span className="sr-only">Refrescar neuronas</span>
            </Button>
          </div>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center" aria-label="Resumen de tus neuronas">
          {[
            ["Neuronas", neurons.length],
            ["En línea", enLinea],
            ["Sin conexión", neurons.length - enLinea],
          ].map(([rotulo, valor]) => (
            <div key={rotulo} className="rounded-xl border border-white/10 bg-black/20 px-2 py-2">
              <dt className="text-[11px] text-white/50">{rotulo}</dt>
              <dd className="text-lg font-semibold tabular-nums text-white/90">{loading && neurons.length === 0 ? "…" : valor}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[11px] text-white/40">{summarizeNeurons(neurons)}</p>
      </header>

      <SeccionesAcomodables
        clave="starseed.cerebro.neuronas.secciones.v1"
        etiqueta="Secciones de Neuronas"
        secciones={secciones}
        abrir={abrirSeccion}
      />
    </div>
  );
}

/** Estado vacío / cargando común de las secciones de Neuronas. */
function EstadoNeuronasVacio({ cargando }: { cargando: boolean }) {
  if (cargando) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/20 p-4 text-xs text-white/55" role="status">
        <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden /> Detectando este dispositivo (capacidades, IA local, batería)…
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-dashed border-white/15 p-6 text-center">
      <Cpu className="mx-auto mb-2 h-8 w-8 text-white/25" aria-hidden />
      <p className="text-sm text-white/60">Aún no hay neuronas registradas.</p>
      <p className="mt-1 text-xs text-white/45">Inicia sesión: este aparato se registrará como tu primera neurona y los demás aparecerán al abrir StarSeed en ellos.</p>
    </div>
  );
}

/* ═══════════════════════ Badge de estado de Hermione ═══════════════════════ */

/**
 * Badge simple y EXPORTABLE del estado del puente Hermione ("en línea / sin
 * neurona / reintentando / inactiva") + nº de mensajes en cola. Reutilizable en
 * cualquier superficie (cabecera del panel, barra de estado, etc.).
 */
export function HermioneStatusBadge({ className }: { className?: string }) {
  const { status, label, pending } = useHermioneStatus();
  const tone =
    status === "online"
      ? "border-fuchsia-400/40 text-fuchsia-200 bg-fuchsia-500/10"
      : status === "reintentando"
        ? "border-amber-400/40 text-amber-200 bg-amber-500/10"
        : status === "sin-neurona"
          ? "border-zinc-500/30 text-zinc-300 bg-zinc-500/10"
          : "border-white/10 text-white/40 bg-black/20";
  return (
    <Badge variant="outline" className={cn("text-[9px] gap-1", tone, className)} title={label}>
      <Sparkles className={cn("w-3 h-3", status === "online" && "animate-pulse")} />
      {label}
      {pending > 0 && <span className="ml-0.5 opacity-80">· {pending} en cola</span>}
    </Badge>
  );
}

/* ═══════════════════════════ Tarjeta de neurona ═══════════════════════════ */

function NeuronCard({
  neuron: n,
  live,
  brainId,
  brainName,
  onChanged,
  enfoque = 0,
}: {
  neuron: Neuron;
  live: boolean;
  brainId: string | null;
  brainName?: string;
  onChanged: () => void;
  /** Cambia (sube) cuando alguien pide abrir los ajustes de ESTA neurona desde fuera. */
  enfoque?: number;
}) {
  const Icon = KIND_ICONS[n.kind] ?? Cpu;
  const confirm = useConfirm();
  const [settings, setSettings] = useState<NeuronSettings>(() => settingsFor(n.id));
  const [syncOn, setSyncOn] = useState<boolean>(n.permissions?.sync ?? true);
   const [hermioneSync, setHermioneSyncState] = useState<boolean>(() => neuronHermioneSyncEnabled(n.capabilities));
   const [showInstallerDialog, setShowInstallerDialog] = useState(false);

   // Nombre editable
   const [editing, setEditing] = useState(false);
   const [draftName, setDraftName] = useState(n.name);

   // Notas (autosave al salir del campo)
   const [notes, setNotes] = useState(settings.notes ?? "");

   // Solicitud de archivo
   const [requestOpen, setRequestOpen] = useState(false);
   const [requestNote, setRequestNote] = useState("");
   const [requesting, setRequesting] = useState(false);

  // Re-sincroniza estado local cuando cambia la neurona (evento/refresh).
  useEffect(() => {
    const s = settingsFor(n.id);
    setSettings(s);
    setNotes(s.notes ?? "");
    setSyncOn(n.permissions?.sync ?? true);
    setHermioneSyncState(neuronHermioneSyncEnabled(n.capabilities));
    setDraftName(n.name);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n.id, n.name, n.permissions?.sync, neuronHermioneSyncEnabled(n.capabilities)]);

  const patchSettings = (patch: Partial<NeuronSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      ...(patch.casaos ? { casaos: { ...(prev.casaos ?? {}), ...patch.casaos } } : {}),
    }));
    try { setNeuronSettings(n.id, patch); } catch { /* defensivo */ }
  };

  const commitName = () => {
    const name = draftName.trim();
    if (name && name !== n.name) {
      try { setNeuronName(n.id, name); } catch { /* */ }
      toast.success("Nombre de la neurona actualizado.");
      onChanged();
    }
    setEditing(false);
  };

  const forget = async (yaConfirmado = false) => {
    const ok = yaConfirmado || await confirm({
      title: "Olvidar neurona",
      description: `¿Olvidar «${n.name}»? Se quita del registro de tu cuenta (no borra nada en ese dispositivo).`,
      destructive: true,
    });
    if (!ok) return;
    const done = await removeNeuron(n.id);
    if (done) {
      toast.success("Neurona olvidada.");
      onChanged();
    } else {
      toast.error("No se pudo olvidar la neurona.");
    }
  };

   const sendFileRequest = async () => {
     setRequesting(true);
     try {
       await sendAccountBroadcast("file-request", {
         // Destino: deviceId de sync publicado en capacidades; si la neurona es
         // antigua y no lo publica aún, su id de neurona (el receptor acepta ambos).
         toDevice: n.capabilities?.syncDeviceId || n.id,
         fromDevice: syncDeviceId(),
         note: requestNote.trim() || undefined,
         at: Date.now(),
       });
       toast.success(`Solicitud enviada a «${n.name}». El archivo aparecerá en tus archivos al subirlo.`);
       setRequestOpen(false);
       setRequestNote("");
     } finally {
       setRequesting(false);
     }
   };

   // Para la neurona actual, calcular los datos para la sección de contenedor de agentes
   let colmenaData: NeuronaColmena | null = null;
   let botones: { desconectar: Boton; contenedor: Boton; instalar: Boton } | null = null;
   if (n.isThisDevice) {
     // We don't have the node id, so we set it to null for now.
     const nodo: string | null = null;

     // We approximate vivo as whether the neuron is online.
     const vivo: boolean = n.online ?? false;

     // Determine SO from the capabilities.
     const ua = `${n.capabilities.platform} ${n.capabilities.browser || ""}`.trim();
     const so: SO = soDesdeAgente(ua, "", !!n.capabilities.touch);

     // We don't have enCurso, so we set it to 0.
     const enCurso: number = 0;

     // We don't have contenedor info, so we set it to null.
     const contenedor: ContenedorNodo | null = null;

     // We don't have desconectando info, so we set it to false.
     const desconectando: boolean = false;

     colmenaData = {
       nodo,
       vivo,
       so,
       enCurso,
       contenedor,
       desconectando,
     };
     botones = botonesNeurona(colmenaData);
   }
<<<<<<< HEAD

  // CER1128-DISEÑO · la tarjeta se ve compacta (nombre, sistema, estado con texto, última vez y acciones) y sus ajustes
  // se despliegan debajo. Abierta de inicio solo en ESTE aparato; «Ajustes» desde otra tarjeta la abre y la trae a la vista.
  const [abierta, setAbierta] = useState<boolean>(!!n.isThisDevice);
  const caja = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!enfoque) return;
    setAbierta(true);
    const t = setTimeout(() => {
      try {
        caja.current?.scrollIntoView({ block: "start", behavior: "smooth" });
      } catch {
        /* sin scrollIntoView (jsdom) */
      }
    }, 120);
    return () => clearTimeout(t);
  }, [enfoque]);
  const [modoRend, setModoRend] = useState<PerfMode>(() => getPerfMode());
  const hermesVinculado = isHermesLinked(n.capabilities);
  const estado = n.isThisDevice
    ? { texto: "Este aparato", tono: "bien" as const }
    : live
      ? { texto: "En línea", tono: "bien" as const }
      : { texto: "Sin conexión", tono: "apagado" as const };
  const sistema = [KIND_LABELS[n.kind] ?? "Dispositivo", n.capabilities?.platform, n.capabilities?.browser].filter(Boolean).join(" · ");

  const masAcciones: AccionTarjeta[] = [
    { id: "renombrar", texto: "Renombrar", onSelect: () => { setDraftName(n.name); setEditing(true); } },
    ...(!n.isThisDevice && !hermesVinculado
      ? [{
          id: "hermes",
          texto: "Sincronizar con Hermes",
          onSelect: () => {
            void linkHermesToNeuron(n.id).then((ok) => {
              if (ok) { toast.success("Sincronización con Hermes activada"); window.dispatchEvent(new Event(NEURON_EVENT)); }
              else toast.error("No se pudo vincular Hermes");
            });
          },
        }]
      : []),
    ...(!n.isThisDevice
      ? [{
          id: "olvidar",
          texto: "Olvidar neurona",
          peligrosa: true,
          confirmar: `¿Olvidar «${n.name}»? Se quita del registro de tu cuenta (no borra nada en ese aparato).`,
          textoConfirmar: "Sí, olvidar",
          onSelect: () => void forget(true),
        }]
      : []),
  ];
=======
>>>>>>> 4fe83d36e (salvavidas · COL1012J: trabajo del agente antes de las puertas (tsc / vitest))

  return (
    <article
      ref={caja}
      aria-label={`Neurona ${n.name}`}
      data-testid="neurona-ajustes"
      className={cn(
        "scroll-mt-20 rounded-2xl border bg-black/20",
        n.isThisDevice ? "border-emerald-400/30 ring-1 ring-emerald-400/15" : "border-white/10",
      )}
    >
      {/* ── Cabecera uniforme: icono · nombre · sistema y última vez · estado con texto · acciones ── */}
      <div className="flex flex-wrap items-center gap-3 p-3 sm:p-4">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-black/30" aria-hidden>
          <Icon className="h-5 w-5 text-emerald-300" />
        </span>
        <div className="min-w-0 flex-1 basis-40">
          {editing ? (
            <form
              className="flex items-center gap-1.5"
              onSubmit={(e) => { e.preventDefault(); commitName(); }}
            >
              <Input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") setEditing(false); }}
                className="h-10 border-white/10 bg-background/60 text-sm"
                aria-label={`Nuevo nombre de ${n.name}`}
                autoFocus
                maxLength={60}
              />
              <Button type="submit" variant="ghost" size="sm" className="h-10 cursor-pointer px-2">
                <Check className="h-4 w-4 text-emerald-400" aria-hidden />
                <span className="sr-only">Guardar nombre</span>
              </Button>
            </form>
          ) : (
            <p className="break-words text-sm font-semibold leading-snug text-white/90">{n.name}</p>
          )}
          <p className="mt-0.5 break-words text-[11px] text-white/50">
            {sistema}
            {!live && !n.isThisDevice ? ` · visto ${timeAgo(n.last_seen_at)}` : ""}
          </p>
        </div>
        <EtiquetaEstado texto={estado.texto} tono={estado.tono} />
        <div className="flex w-full flex-wrap items-center justify-end gap-1.5 sm:w-auto">
          {!n.isThisDevice && (
            <Button
              variant="outline"
              size="sm"
              className="h-10 cursor-pointer gap-1.5 whitespace-normal border-cyan-400/25 text-xs text-cyan-200 hover:bg-cyan-500/10 [@media(pointer:coarse)]:h-11"
              aria-expanded={requestOpen}
              onClick={() => setRequestOpen((v) => !v)}
            >
              <FileDown className="h-3.5 w-3.5" aria-hidden /> Solicitar archivo
            </Button>
          )}
          <Button
            variant={abierta ? "secondary" : "outline"}
            size="sm"
            className="h-10 cursor-pointer gap-1.5 whitespace-normal text-xs [@media(pointer:coarse)]:h-11"
            aria-expanded={abierta}
            onClick={() => setAbierta((v) => !v)}
          >
            <Settings2 className="h-3.5 w-3.5" aria-hidden />
            {abierta ? "Ocultar ajustes" : "Ajustes"}
          </Button>
          {hermesVinculado && !n.isThisDevice && (
            <span className="text-[11px] text-emerald-300/80">Hermes vinculado</span>
          )}
          <MenuMas acciones={masAcciones} etiqueta={`Más acciones de ${n.name}`} />
        </div>
      </div>

      {/* ── Solicitar archivo (en línea) ── */}
      {requestOpen && !n.isThisDevice && (
        <div className="mx-3 mb-3 space-y-2 rounded-xl border border-cyan-400/20 bg-cyan-500/[0.05] p-3 sm:mx-4">
          <p className="text-[11px] text-white/55">
            La neurona mostrará un aviso para elegir o subir el archivo; quedará al instante en los archivos de tu cuenta.
            {settingsFor(n.id).fileRequests === false && (
              <span className="text-amber-300/90"> Aviso: esa neurona tiene las solicitudes de archivos desactivadas.</span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={requestNote}
              onChange={(e) => setRequestNote(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !requesting) void sendFileRequest(); }}
              placeholder="¿Qué archivo necesitas? (opcional)"
              aria-label={`Qué archivo pides a ${n.name}`}
              className="h-10 min-w-0 flex-1 border-white/10 bg-black/30 text-sm"
              maxLength={140}
            />
            <Button size="sm" className="h-10 shrink-0 cursor-pointer gap-1.5" disabled={requesting} onClick={() => void sendFileRequest()}>
              {requesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
              Enviar
            </Button>
          </div>
        </div>
      )}

      {/* ── Ajustes desplegables de la neurona ── */}
      <div hidden={!abierta} className="space-y-2 border-t border-white/[0.07] p-3 sm:p-4">
        {/* Siempre disponible (pantalla cerrada) · neurona insomne (INS1027D) */}
        <InsomneFicha neurona={n} />

        <Plegable
          titulo="Permisos y comportamiento"
          descripcion="Archivos, control por voz, escucha de Aurora y sincronización automática."
          icono={<MousePointerClick className="h-4 w-4" />}
          abiertoPorDefecto
          discreto
        >
          <div className="divide-y divide-white/[0.06]">
            <FilaAjuste
              rotulo="Solicitudes de archivos"
              descripcion="Aceptar «Solicitar archivo a esta neurona»."
              interruptor={{ marcado: settings.fileRequests !== false, onCambio: (v) => patchSettings({ fileRequests: v }) }}
            />
            <FilaAjuste
              rotulo="Control de pantalla por voz"
              descripcion="Aurora puede manejar la pantalla al pedírselo."
              interruptor={{ marcado: settings.screenVoice !== false, onCambio: (v) => patchSettings({ screenVoice: v }) }}
            />
            <FilaAjuste
              rotulo="Escucha de fondo de Aurora"
              descripcion="Solo funciona con la app instalada."
              interruptor={{ marcado: settings.auroraListening !== false, onCambio: (v) => patchSettings({ auroraListening: v }) }}
            />
            <FilaAjuste
              rotulo="Sincronización automática"
              descripcion="Contexto, memorias y ajustes en vivo."
              interruptor={{
                marcado: syncOn,
                onCambio: (v) => {
                  setSyncOn(v);
                  try { setPermission(n.id, "sync", v); } catch { /* */ }
                },
              }}
            />
            {hermesVinculado && (
              <FilaAjuste
                rotulo="Sincronizar chats de Hermione"
                descripcion="Usa esta neurona para los chats y memorias de Hermione."
                interruptor={{
                  marcado: hermioneSync,
                  onCambio: (v) => {
                    setHermioneSyncState(v);
                    void setNeuronHermioneSync(n.id, v).then((ok) => {
                      if (ok) toast.success(v ? "Hermione sincroniza en esta neurona." : "Hermione ya no sincroniza en esta neurona.");
                      else { setHermioneSyncState(!v); toast.error("No se pudo actualizar la sincronización de Hermione."); }
                    });
                  },
                }}
              />
            )}
          </div>
        </Plegable>

        <Plegable
          titulo="Papel y rendimiento"
          descripcion="Si esta neurona piensa, guarda o ambas cosas, y cuánto anima la interfaz."
          icono={<Brain className="h-4 w-4" />}
          abiertoPorDefecto={!!n.isThisDevice}
          discreto
        >
          <div className="divide-y divide-white/[0.06]">
            <FilaAjuste
              rotulo="Rol de la neurona"
              descripcion={ROLES.find((r) => r.id === (settings.role ?? "ambos"))?.hint}
              control={
                <ControlSegmentado
                  etiqueta="Rol de la neurona"
                  opciones={ROLES.map((r) => ({ valor: r.id, texto: r.label }))}
                  valor={settings.role ?? "ambos"}
                  onCambio={(v) => patchSettings({ role: v })}
                />
              }
            />
            {n.isThisDevice && (
              <FilaAjuste
                rotulo="Modo de rendimiento"
                descripcion={{
                  auto: "El sistema elige según tu aparato.",
                  alto: "Todos los efectos visuales.",
                  eco: "Menos animaciones y fondos más ligeros.",
                  eficiente: "Pausa animaciones, transiciones y desenfoques; ahorra batería.",
                }[modoRend] ?? "El sistema elige según tu aparato."}
                control={
                  <ControlSegmentado
                    etiqueta="Modo de rendimiento"
                    opciones={[
                      { valor: "auto" as PerfMode, texto: "Auto" },
                      { valor: "alto" as PerfMode, texto: "Alto" },
                      { valor: "eco" as PerfMode, texto: "Eco" },
                      { valor: "eficiente" as PerfMode, texto: "Eficiente" },
                    ]}
                    valor={modoRend}
                    onCambio={(v) => { setPerfMode(v); setModoRend(v); }}
                  />
                }
              />
            )}
          </div>
        </Plegable>

        <Plegable
          titulo="Qué sincroniza"
          descripcion="Memorias, biblioteca y con qué otras neuronas comparte."
          icono={<FolderSync className="h-4 w-4" />}
          discreto
        >
          <div className="divide-y divide-white/[0.06]">
            <FilaAjuste
              rotulo="Memorias de los cerebros"
              descripcion="Sincronizar las memorias de los cerebros con esta neurona."
              interruptor={{ marcado: settings.syncBrains !== false, onCambio: (v) => patchSettings({ syncBrains: v }) }}
            />
            <FilaAjuste
              rotulo="Datos de la biblioteca"
              descripcion="Sincronizar la biblioteca de la cuenta con esta neurona."
              interruptor={{ marcado: settings.syncLibrary !== false, onCambio: (v) => patchSettings({ syncLibrary: v }) }}
            />
            <FilaAjuste
              rotulo="Otras neuronas de la cuenta"
              descripcion="Sincronizar con las demás neuronas de tu cuenta."
              interruptor={{ marcado: settings.syncNeurons !== false, onCambio: (v) => patchSettings({ syncNeurons: v }) }}
            />
            <FilaAjuste
              rotulo="Neuronas externas"
              descripcion="Sincronizar con neuronas de fuera de tu cuenta (apagado por defecto)."
              interruptor={{ marcado: settings.syncExternal === true, onCambio: (v) => patchSettings({ syncExternal: v }) }}
            />
          </div>
        </Plegable>

        <Plegable
          titulo="Ficha de la neurona"
          descripcion="Identidad, aparatos, permisos, papel en la red y salud."
          icono={<Cpu className="h-4 w-4" />}
          montarAlAbrir
          discreto
        >
          <FichaNeurona
            neurona={n}
            alCambiar={onChanged}
            extras={[
              { id: "permisos", titulo: "Permisos", palabras: "control remoto terminal archivos sincronía aceptar sin preguntar", contenido: <SeccionPermisos neurona={n} alCambiar={onChanged} /> },
              { id: "papel", titulo: "Papel en la red", palabras: "relé servidor almacén cómputo horario enchufado wifi", contenido: <SeccionPapelRed neurona={n} alCambiar={onChanged} /> },
              { id: "salud", titulo: "Salud", palabras: "latido latencia versión avisos batería", contenido: <SeccionSalud neurona={n} /> },
            ]}
          />
        </Plegable>

        {/* Vínculo con esta neurona (VIN1107A): vías y latencia, sincronizaciones, capas compartidas, ajustes. */}
        {!n.isThisDevice && (
          <Plegable
            titulo="Vínculo, vías y latencia"
            descripcion="Por dónde llega, cuánto tarda y qué capas compartís."
            icono={<Link2 className="h-4 w-4 text-emerald-300" />}
            montarAlAbrir
            discreto
          >
            <PanelVinculo neurona={n.id} ambito={{ propia: true }} />
          </Plegable>
        )}

        <Plegable
          titulo="Señales y conectividad"
          descripcion={n.isThisDevice ? "Antenas y medios de este aparato." : `Antenas y medios preferidos para «${n.name}».`}
          icono={<Radio className="h-4 w-4" />}
          montarAlAbrir
          discreto
        >
          {n.isThisDevice ? (
            // Esta neurona = dispositivo real ⇒ edita los ajustes de conectividad reales de la cuenta.
            <ConnectivityConfigPanel mode="account" compact />
          ) : (
            // Otra neurona ⇒ config portátil por neurona (controlada/persistida aquí).
            <ConnectivityConfigPanel
              mode="portable"
              compact
              contextLabel={n.name}
              value={normalizeConnectivityConfig(settings.connectivity)}
              onChange={(next) => patchSettings({ connectivity: next })}
            />
          )}
        </Plegable>

        <Plegable
          titulo="Notas"
          descripcion={notes.trim() ? notes.trim().slice(0, 80) : "Dónde está, para qué la usas, recordatorios."}
          icono={<StickyNote className="h-4 w-4" />}
          discreto
        >
          <Textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => { if ((settings.notes ?? "") !== notes) patchSettings({ notes }); }}
            placeholder="Dónde está, para qué la usas, recordatorios…"
            aria-label={`Notas de ${n.name}`}
            className="min-h-[72px] border-white/10 bg-black/30 text-sm"
            maxLength={500}
          />
        </Plegable>

        {/* CasaOS por neurona (SOP §6b): ya trae su propia cabecera plegable. */}
        <CasaOsSection
          neuron={n}
          settings={settings}
          patchSettings={patchSettings}
          brainId={brainId}
          brainName={brainName}
        />

        {/* Contenedor de agentes (solo este aparato) */}
        {n.isThisDevice && colmenaData && (
          <Plegable
            titulo="Trabajar para el enjambre"
            descripcion="Si este aparato puede procesar tareas de los agentes como la Mac."
            icono={<Server className="h-4 w-4" />}
            discreto
          >
            <div className="space-y-3">
              {/* Panel de instalación si no hay nodo */}
              {colmenaData.nodo === null && (
                <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                  <h3 className="mb-2 text-xs font-semibold text-white/80">Contenedor de agentes</h3>
                  <dl className="space-y-2">
                    <div className="space-y-1">
                      <dt className="text-[11px] font-semibold text-white/50">QUÉ</dt>
                      <dd className="text-[11px] text-white/45">
                        El trabajador permite que esta neurona procese tareas del enjambre como lo hace la Mac.
                      </dd>
                    </div>
                    <div className="space-y-1">
                      <dt className="text-[11px] font-semibold text-white/50">POR QUÉ</dt>
                      <dd className="text-[11px] text-white/45">
                        {(() => {
                          const senales: SenalesNavegador = {
                            userAgent: `${n.capabilities.platform} ${n.capabilities.browser || ""}`.trim(),
                            plataforma: n.capabilities.platform,
                            memoriaGB: n.capabilities.memoryGb,
                            nucleos: n.capabilities.cores,
                            bateria: n.capabilities.battery
                              ? { nivel: n.capabilities.battery.level ?? 0, cargando: n.capabilities.battery.charging ?? false }
                              : null,
                            redMedida: false, // No tenemos esta información en las capacidades
                          };
                          return estimarDesdeNavegador(senales, !!n.capabilities.touch).explica;
                        })()}
                      </dd>
                    </div>
                    <div className="space-y-1">
                      <dt className="text-[11px] font-semibold text-white/50">CÓMO</dt>
                      <dd className="text-[11px] text-white/45">
                        El comando de instalación se proporcionará cuando el emisor de códigos esté disponible (después de la migración de nodos).
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
            </div>
          </Plegable>
        )}
      </div>
<<<<<<< HEAD
    </article>
=======

      {/* ── Rol ── */}
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[11px] text-white/50 inline-flex items-center gap-1.5">
          <Brain className="w-3.5 h-3.5 text-emerald-300/80" /> Rol de la neurona:
        </span>
        <div className="inline-flex rounded-lg border border-white/10 overflow-hidden">
          {ROLES.map((r) => (
            <button
              key={r.id}
              title={r.hint}
              onClick={() => patchSettings({ role: r.id })}
              className={cn(
                "px-3 py-1.5 text-xs transition-colors cursor-pointer",
                (settings.role ?? "ambos") === r.id
                  ? "bg-emerald-500/20 text-emerald-100"
                  : "text-white/55 hover:bg-white/5",
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {/* ── Notas ── */}
      <div className="space-y-1">
        <label className="text-[11px] text-white/50 inline-flex items-center gap-1.5">
          <StickyNote className="w-3.5 h-3.5 text-amber-300/80" /> Notas de esta neurona
        </label>
        <Textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => { if ((settings.notes ?? "") !== notes) patchSettings({ notes }); }}
          placeholder="Dónde está, para qué la usas, recordatorios…"
          className="min-h-[52px] text-sm bg-black/30 border-white/10"
          maxLength={500}
        />
      </div>

       {/* ── CasaOS por neurona (SOP §6b) ── */}
       <CasaOsSection
         neuron={n}
         settings={settings}
         patchSettings={patchSettings}
         brainId={brainId}
         brainName={brainName}
       />

        {/* ── Contenedor de agentes ── */}
        {n.isThisDevice && (
          <div className="mt-4 space-y-3">
            {/* Mostrar los botones si hay un nodo de MetaGenesis */}
            {colmenaData.nodo !== null && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Button
                  variant={botones.desconectar.habilitado ? "outline" : "ghost"}
                  size="sm"
                  className={`cursor-pointer h-7 gap-1.5 text-xs border-cyan-400/25 text-cyan-200 hover:bg-cyan-500/10 ${!botones.desconectar.habilitado ? "cursor-default opacity-50" : ""}`}
                  onClick={() => {
                    // TODO: Implementar la lógica de desconectar
                    toast.info("Funcionalidad de desconectar aún no implementada");
                  }}
                  disabled={!botones.desconectar.habilitado}
                >
                  {botones.desconectar.etiqueta}
                </Button>
                <Button
                  variant={botones.contenedor.habilitado ? "outline" : "ghost"}
                  size="sm"
                  className={`cursor-pointer h-7 gap-1.5 text-xs border-emerald-400/25 text-emerald-200 hover:bg-emerald-500/10 ${!botones.contenedor.habilitado ? "cursor-default opacity-50" : ""}`}
                  onClick={() => {
                    // TODO: Implementar la lógica de contenedor
                    toast.info("Funcionalidad de contenedor aún no implementada");
                  }}
                  disabled={!botones.contenedor.habilitado}
                >
                  {botones.contenedor.etiqueta}
                </Button>
              </div>
            )}
            {/* Mostrar el panel de instalación si no hay nodo pero el SO es compatible */}
            {colmenaData.nodo === null && (
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4">
                <h3 className="text-xs font-semibold text-white/80 mb-2">Contenedor de agentes</h3>
                <div className="space-y-2">
                  {/* QUÉ */}
                  <div className="space-y-1">
                    <p className="text-[11px] text-white/50 font-semibold">QUÉ</p>
                    <p className="text-[11px] text-white/40">
                      El trabajador permite que esta neurona procese tareas del enjambre como lo hace la Mac.
                    </p>
                  </div>
                  {/* POR QUÉ */}
                  <div className="space-y-1">
                    <p className="text-[11px] text-white/50 font-semibold">POR QUÉ</p>
                    <p className="text-[11px] text-white/40">
                      {(() => {
                        const senales: SenalesNavegador = {
                          userAgent: `${n.capabilities.platform} ${n.capabilities.browser || ""}`.trim(),
                          plataforma: n.capabilities.platform,
                          memoriaGB: n.capabilities.memoryGb,
                          nucleos: n.capabilities.cores,
                          bateria: n.capabilities.battery
                            ? { nivel: n.capabilities.battery.level ?? 0, cargando: n.capabilities.battery.charging ?? false }
                            : null,
                          redMedida: false, // No tenemos esta información en las capacidades
                        };
                        const estimacion = estimarDesdeNavegador(senales, !!n.capabilities.touch);
                        return estimacion.explica;
                      })()}
                    </p>
                  </div>
                  {/* CÓMO */}
                  <div className="space-y-1">
                    <p className="text-[11px] text-white/50 font-semibold">CÓMO</p>
                    <p className="text-[11px] text-white/40">
                      El comando de instalación se proporcionará cuando el emisor de códigos esté disponible (después de la migración de nodos).
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

       {/* ── Señales y conectividad por neurona (Adenda 100) ── */}
      {n.isThisDevice ? (
        // Esta neurona = dispositivo real ⇒ edita los ajustes de conectividad
        // reales de la cuenta (auto-persistidos por el panel vía localStorage).
        <ConnectivityConfigPanel mode="account" compact />
      ) : (
        // Otra neurona ⇒ config portátil por neurona (controlada/persistida aquí).
        <ConnectivityConfigPanel
          mode="portable"
          compact
          contextLabel={n.name}
          value={normalizeConnectivityConfig(settings.connectivity)}
          onChange={(next) => patchSettings({ connectivity: next })}
        />
      )}

      {/* ── Sincronización por neurona ── */}
      <div className="space-y-2">
        <span className="text-[11px] text-white/50 inline-flex items-center gap-1.5">
          <FolderSync className="w-3.5 h-3.5 text-emerald-300/80" /> Qué sincroniza esta neurona
        </span>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <SettingRow
            icon={Brain}
            label="Memorias de los cerebros"
            hint="Sincronizar las memorias de los cerebros con esta neurona"
            checked={settings.syncBrains !== false}
            onChange={(v) => patchSettings({ syncBrains: v })}
          />
          <SettingRow
            icon={Library}
            label="Datos de la biblioteca"
            hint="Sincronizar la biblioteca de la cuenta con esta neurona"
            checked={settings.syncLibrary !== false}
            onChange={(v) => patchSettings({ syncLibrary: v })}
          />
          <SettingRow
            icon={Network}
            label="Otras neuronas de la cuenta"
            hint="Sincronizar con las demás neuronas de tu cuenta"
            checked={settings.syncNeurons !== false}
            onChange={(v) => patchSettings({ syncNeurons: v })}
          />
          <SettingRow
            icon={Globe}
            label="Neuronas externas"
            hint="Sincronizar con neuronas de fuera de tu cuenta (desactivado por defecto)"
            checked={settings.syncExternal === true}
            onChange={(v) => patchSettings({ syncExternal: v })}
          />
        </div>
      </div>
    </div>
>>>>>>> 4fe83d36e (salvavidas · COL1012J: trabajo del agente antes de las puertas (tsc / vitest))
  );
}

/* ─────────────────────────── Fila de ajuste ─────────────────────────── */

function SettingRow({
  icon: RowIcon,
  label,
  hint,
  checked,
  onChange,
}: {
  icon: typeof Monitor;
  label: string;
  hint: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/20 p-2.5">
      <div className="flex items-start gap-2 min-w-0">
        <RowIcon className="w-3.5 h-3.5 text-white/40 mt-0.5 shrink-0" />
        <div className="min-w-0">
          <p className="text-xs font-semibold leading-tight text-white/85">{label}</p>
          <p className="text-[10px] text-muted-foreground leading-snug">{hint}</p>
        </div>
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

/* ═══════════════════════ Subsección CasaOS ═══════════════════════ */

function CasaOsSection({
  neuron: n,
  settings,
  patchSettings,
  brainId,
  brainName,
}: {
  neuron: Neuron;
  settings: NeuronSettings;
  patchSettings: (patch: Partial<NeuronSettings>) => void;
  brainId: string | null;
  brainName?: string;
}) {
  const [open, setOpen] = useState<boolean>(!!settings.casaos?.enabled);
  const [url, setUrl] = useState<string>(settings.casaos?.url ?? "");
  const [probing, setProbing] = useState(false);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [embedOpen, setEmbedOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [appsOpen, setAppsOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  const urlRef = useRef(url);
  urlRef.current = url;

  useEffect(() => {
    setUrl(settings.casaos?.url ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n.id]);

  const saveUrl = () => {
    const normalized = normalizeCasaUrl(urlRef.current);
    if (normalized !== urlRef.current) setUrl(normalized);
    if ((settings.casaos?.url ?? "") !== normalized) {
      patchSettings({ casaos: { url: normalized } });
    }
  };

  const probe = async () => {
    const target = normalizeCasaUrl(url);
    if (!target) {
      toast.error("Escribe primero la URL del panel (http://ip:puerto).");
      return;
    }
    saveUrl();
    setProbing(true);
    setReachable(null);
    const ok = await probeCasaOs(target);
    setReachable(ok);
    setProbing(false);
    if (ok) toast.success("CasaOS alcanzable desde este dispositivo.");
    else toast.error("No se pudo alcanzar. ¿Está encendido y en la misma red?");
  };

  const openPanel = () => {
    const target = normalizeCasaUrl(url);
    if (!target) {
      toast.error("Configura primero la URL del panel.");
      return;
    }
    try { window.open(target, "_blank", "noopener,noreferrer"); } catch { /* */ }
  };

  /** Registra el CasaOS de esta neurona como servidor de memoria del cerebro. */
  const linkAsMemoryServer = async () => {
    const target = normalizeCasaUrl(url);
    if (!target) {
      toast.error("Configura primero la URL del panel.");
      return;
    }
    saveUrl();
    setLinking(true);
    try {
      const srv = await saveServer({
        name: `CasaOS · ${n.name}`,
        kind: "service",
        endpoint: target,
        config: { connector: "casaos", neuronId: n.id, note: "Servidor casero CasaOS de una neurona (Cerebro → Neuronas)." },
        status: reachable ? "conectado" : "pendiente",
      });
      if (!srv) {
        toast.error("No se pudo registrar el servidor. ¿Has iniciado sesión?");
        return;
      }
      if (brainId) {
        const link = await linkServer(brainId, srv.id, {
          role: "storage",
          sync: { direction: "both", auto: true },
        });
        if (link) {
          toast.success(`CasaOS de «${n.name}» vinculado como servidor de memoria de ${brainName ? `«${brainName}»` : "este cerebro"}.`);
        } else {
          toast.success("Servidor CasaOS registrado. Enlázalo a un cerebro en Gestión avanzada de cerebros.");
        }
      } else {
        toast.success("Servidor CasaOS registrado en tu registro de servidores de cerebros.");
      }
    } finally {
      setLinking(false);
    }
  };

  const enabled = !!settings.casaos?.enabled;

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.02] overflow-hidden">
      {/* Cabecera plegable */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2.5 text-left cursor-pointer hover:bg-white/[0.03] transition-colors"
      >
        <HardDrive className="w-4 h-4 text-sky-300" />
        <span className="text-xs font-semibold text-white/85">CasaOS — servidor casero de esta neurona</span>
        {enabled && normalizeCasaUrl(url) && (
          <Badge variant="outline" className="text-[9px] border-sky-400/30 text-sky-200 bg-sky-500/10">activo</Badge>
        )}
        {reachable === true && (
          <Badge variant="outline" className="text-[9px] border-emerald-400/30 text-emerald-300 bg-emerald-500/10">alcanzable</Badge>
        )}
        {reachable === false && (
          <Badge variant="outline" className="text-[9px] border-red-400/30 text-red-300 bg-red-500/10">no alcanzable</Badge>
        )}
        <ChevronDown className={cn("w-4 h-4 ml-auto text-white/40 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="px-3 pb-3 space-y-3 border-t border-white/5 pt-3">
          <p className="text-[11px] text-white/50 leading-relaxed">
            <a
              href="https://github.com/IceWhaleTech/CasaOS"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sky-300 hover:underline"
            >
              CasaOS
            </a>{" "}
            convierte este dispositivo en tu nube personal (Go + Docker): panel web, App Store y apps que sirven a
            todas tus neuronas — almacén de cerebros/memorias y motor de IA local para Astraura.
          </p>

          {/* Activación + URL */}
          <div className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/20 p-2.5">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white/85">Usar el CasaOS de esta neurona</p>
              <p className="text-[10px] text-muted-foreground">El OS lo ofrecerá como servidor/almacén donde aplique.</p>
            </div>
            <Switch
              checked={enabled}
              onCheckedChange={(v) => patchSettings({ casaos: { enabled: v } })}
              aria-label="Activar CasaOS en esta neurona"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <Input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              onBlur={saveUrl}
              onKeyDown={(e) => { if (e.key === "Enter") void probe(); }}
              placeholder="http://192.168.1.50:80"
              className="h-8 text-sm bg-black/30 border-white/10 flex-1 min-w-[200px]"
            />
            <Button size="sm" variant="outline" className="cursor-pointer h-8 gap-1.5 text-xs" disabled={probing} onClick={() => void probe()}>
              {probing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5" />}
              Probar
            </Button>
            <Button size="sm" variant="outline" className="cursor-pointer h-8 gap-1.5 text-xs" onClick={openPanel}>
              <ExternalLink className="w-3.5 h-3.5" /> Abrir panel
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="cursor-pointer h-8 gap-1.5 text-xs"
              onClick={() => setEmbedOpen((v) => !v)}
            >
              <PanelTop className="w-3.5 h-3.5" /> {embedOpen ? "Ocultar vista" : "Vista embebida"}
            </Button>
            <Button
              size="sm"
              className="cursor-pointer h-8 gap-1.5 text-xs bg-emerald-600/80 hover:bg-emerald-600 text-white"
              disabled={linking}
              onClick={() => void linkAsMemoryServer()}
            >
              {linking ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              Vincular como servidor de memoria
            </Button>
          </div>
          <p className="text-[10px] text-white/35">
            Nota: si el OS corre en https y el panel es http de red local, el navegador puede bloquear la
            comprobación y la vista embebida (contenido mixto) — «Abrir panel» funciona igualmente.
          </p>

          {/* Vista embebida opcional */}
          {embedOpen && (
            normalizeCasaUrl(url) ? (
              <div className="space-y-1">
                <iframe
                  src={normalizeCasaUrl(url)}
                  title={`Panel CasaOS de ${n.name}`}
                  sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
                  className="w-full h-[380px] rounded-lg border border-white/10 bg-black/40"
                />
                <p className="text-[10px] text-white/35">
                  Si no carga: los paneles http en red local pueden quedar bloqueados dentro de una página https
                  (contenido mixto). Usa «Abrir panel» en ese caso.
                </p>
              </div>
            ) : (
              <p className="text-[11px] text-amber-300/80">Escribe la URL del panel para poder embeberlo.</p>
            )
          )}

          {/* Guía de instalación (acordeón) */}
          <div className="rounded-lg border border-white/10 overflow-hidden">
            <button
              onClick={() => setGuideOpen((v) => !v)}
              className="w-full flex items-center gap-2 px-3 py-2 text-left cursor-pointer hover:bg-white/[0.03] transition-colors"
            >
              <span className="text-xs font-semibold text-white/80">Guía de instalación paso a paso</span>
              <ChevronDown className={cn("w-3.5 h-3.5 ml-auto text-white/40 transition-transform", guideOpen && "rotate-180")} />
            </button>
            {guideOpen && (
              <ol className="px-3 pb-3 pt-1 space-y-1.5 list-decimal list-inside">
                {CASAOS_STEPS.map((step, i) => (
                  <li key={i} className="text-[11px] text-white/60 leading-relaxed">
                    {step.includes(CASAOS_INSTALL_CMD) ? (
                      <>
                        Ejecuta el instalador oficial:{" "}
                        <code className="rounded bg-black/50 border border-white/10 px-1.5 py-0.5 text-[10px] text-emerald-200 select-all">
                          {CASAOS_INSTALL_CMD}
                        </code>
                      </>
                    ) : (
                      step
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>

          {/* Apps recomendadas (acordeón) */}
          <div className="rounded-lg border border-white/10 overflow-hidden">
            <button
              onClick={() => setAppsOpen((v) => !v)}
              className="w-full flex items-center gap-2 px-3 py-2 text-left cursor-pointer hover:bg-white/[0.03] transition-colors"
            >
              <span className="text-xs font-semibold text-white/80">Apps recomendadas y para qué</span>
              <ChevronDown className={cn("w-3.5 h-3.5 ml-auto text-white/40 transition-transform", appsOpen && "rotate-180")} />
            </button>
            {appsOpen && (
              <ul className="px-3 pb-3 pt-1 space-y-1.5">
                {CASAOS_APPS.map((app) => (
                  <li key={app.name} className="text-[11px] text-white/60 leading-relaxed">
                    <span className="font-semibold text-white/80">{app.name}</span> — {app.why}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
