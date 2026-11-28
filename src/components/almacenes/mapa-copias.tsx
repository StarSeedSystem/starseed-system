"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Input } from "@/components/ui/input";
import {
  HardDrive,
  Database,
  Server,
  Globe,
  Cpu,
  Network,
  AlertTriangle,
  CheckCircle2,
  Info,
  Eye,
  EyeOff,
  Copy,
  Link2,
  Unlink2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Search,
  Filter,
  Layers,
  Archive,
  Brain,
  FolderKanban,
  Shield,
  AlertCircle,
  Check,
  X,
} from "lucide-react";
import {
  TipoAlmacen,
  ModalidadAlmacen,
  ModalidadCarpeta,
  type Almacen,
  type ManifiestoAlmacen,
  crearAlmacen,
  esFundamental,
} from "@/lib/almacenes";
import {
  CopiaUbicacion,
  UbicacionCarpeta,
  MapaUbicacionesCerebro,
  registrarUbicacion,
  actualizarEstadoEnLinea,
  obtenerCopiasDeCarpeta,
  validarReglaDosCopias,
  obtenerEstadoCarpeta,
  obtenerResumenCerebro,
  construirMapaDesdeManifiestos,
  type IncumplimientoDosCopias,
  type EstadoCarpeta,
  type ResumenUbicacionesCerebro,
} from "@/lib/almacenes/ubicaciones";
import { cerebrosEnManifiesto, leerManifiestoDesdeObjeto } from "@/lib/almacenes/manifiesto";
import { listBackends } from "@/lib/storage/backends";

const TIPO_ICONOS: Record<TipoAlmacen, typeof HardDrive> = {
  extraible: HardDrive,
  disco_interno: Database,
  red: Server,
  nube: Globe,
  neurona: Cpu,
  nodo: Network,
};

const MODALIDAD_COLORES: Record<ModalidadAlmacen | ModalidadCarpeta, string> = {
  "cerebro-completo": "violet",
  parte: "blue",
  replica: "amber",
  "respaldo-vivo": "emerald",
  "neurona-nodo": "cyan",
  secundario: "slate",
};

const ESTADO_COLORES: Record<EstadoCarpeta, { bg: string; text: string; icon: typeof CheckCircle2 | typeof AlertTriangle | typeof X }> = {
  en_linea: { bg: "bg-emerald-500/20", text: "text-emerald-300", icon: CheckCircle2 },
  fuera_de_linea: { bg: "bg-amber-500/20", text: "text-amber-300", icon: AlertTriangle },
  sin_copias: { bg: "bg-red-500/20", text: "text-red-300", icon: X },
};

interface AlmacenDetectado {
  almacen: Almacen;
  manifiesto?: ManifiestoAlmacen;
}

export default function MapaCopiasPanel() {
  const [userId, setUserId] = useState<string | null>(null);
  const [cerebros, setCerebros] = useState<{ id: string; name: string }[]>([]);
  const [selectedCerebro, setSelectedCerebro] = useState<string>("");
  const [almacenes, setAlmacenes] = useState<AlmacenDetectado[]>([]);
  const [mapa, setMapa] = useState<MapaUbicacionesCerebro>({});
  const [loading, setLoading] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState<EstadoCarpeta | "todos">("todos");
  const [filtroFundamental, setFiltroFundamental] = useState<"todos" | "true" | "false">("todos");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [incumplimientos, setIncumplimientos] = useState<IncumplimientoDosCopias[]>([]);
  const [resumen, setResumen] = useState<ResumenUbicacionesCerebro | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const sb = createClient();
      const { data: au } = await sb.auth.getUser();
      const uid = au?.user?.id ?? null;
      setUserId(uid);
      if (!uid) return;

      // Cargar cerebros del usuario
      const { data: brains } = await sb.from("brains").select("id,name").eq("owner", uid).order("created_at", { ascending: false });
      const brainsList = ((brains as { id: string; name: string }[]) ?? []).map((b) => ({ id: b.id, name: b.name || b.id }));
      setCerebros(brainsList);
      if (brainsList.length > 0 && !selectedCerebro) {
        setSelectedCerebro(brainsList[0].id);
      }

      // Cargar backends tipo 'local' que representan almacenes físicos
      const backends = await listBackends();
      const locales = backends.filter((b) => b.kind === "local" && b.enabled !== false);
      const detectados: AlmacenDetectado[] = locales.map((b) => {
        const cfg = (b.config as Record<string, unknown>) || {};
        const almacen = crearAlmacen({
          idVolumen: String(cfg.almacenIdVolumen || b.id),
          numeroSerie: String(cfg.almacenNumeroSerie || "desconocido"),
          tipo: (cfg.almacenTipo as TipoAlmacen) || "extraible",
          nombre: b.name,
          modalidad: (cfg.almacenModalidad as ModalidadAlmacen) || "parte",
          medidas: {
            totalBytes: BigInt(Number(cfg.capacityMb) * 1024 * 1024 || 0),
            libreBytes: BigInt(Number(cfg.capacityMb) * 1024 * 1024 * 0.7 || 0),
            velocidadLecturaMbps: Number(cfg.velocidadLecturaMbps) || 100,
            velocidadEscrituraMbps: Number(cfg.velocidadEscrituraMbps) || 80,
            salud: (cfg.salud as Almacen["medidas"]["salud"]) || "buena",
            sistemaArchivos: String(cfg.sistemaArchivos) || "desconocido",
            enLinea: true,
            neuronaId: uid,
          },
          carpetas: cfg.carpetas as Record<string, ModalidadCarpeta> | undefined,
        });
        return { almacen };
      });
      setAlmacenes(detectados);
    } catch (e) {
      console.error("Error cargando mapa de copias:", e);
    }
    setLoading(false);
  }, [selectedCerebro]);

  useEffect(() => {
    load();
  }, [load]);

  // Reconstruir mapa cuando cambian almacenes o cerebro seleccionado
  useEffect(() => {
    if (!selectedCerebro || almacenes.length === 0) {
      setMapa({});
      setIncumplimientos([]);
      setResumen(null);
      return;
    }

    // Simular manifiestos desde backends locales
    const manifiestos: ManifiestoAlmacen[] = almacenes
      .map((a) => {
        const cfg = (a.almacen.medidas as any);
        return {
          versionFormato: 1,
          idVolumen: a.almacen.idVolumen,
          numeroSerie: a.almacen.numeroSerie,
          dueño: userId || "",
          cerebros: a.almacen.modalidad === "cerebro-completo" ? [selectedCerebro] : [],
          partes: a.almacen.carpetas
            ? Object.fromEntries(Object.entries(a.almacen.carpetas).map(([ruta, _]) => [ruta, selectedCerebro]))
            : {},
          cifrado: true,
          algoritmosCifrado: ["AES-GCM-256"],
          fechaCreacion: a.almacen.fechaDeteccion,
          fechaActualizacion: a.almacen.fechaUltimaConexion,
        };
      })
      .filter((m) => m.cerebros.length > 0 || Object.keys(m.partes).length > 0);

    const almacenPorIdVolumen = new Map<string, Almacen>();
    almacenes.forEach((a) => almacenPorIdVolumen.set(a.almacen.idVolumen, a.almacen));

    const nuevoMapa = construirMapaDesdeManifiestos(manifiestos, almacenPorIdVolumen);
    setMapa(nuevoMapa);

    const validacion = validarReglaDosCopias(nuevoMapa);
    setIncumplimientos(validacion.incumplimientos);

    const res = obtenerResumenCerebro(nuevoMapa, selectedCerebro);
    setResumen(res);
  }, [almacenes, selectedCerebro, userId]);

  const cerebro = useMemo(() => cerebros.find((c) => c.id === selectedCerebro), [cerebros, selectedCerebro]);

  const carpetasFiltradas = useMemo(() => {
    if (!mapa[selectedCerebro]) return [] as { ruta: string; ubicacion: UbicacionCarpeta }[];
    const entries = Object.entries(mapa[selectedCerebro].carpetas);
    return entries
      .filter(([ruta, ubicacion]) => {
        const estado = obtenerEstadoCarpeta(mapa, ruta);
        const fundamental = ubicacion.copias.some((c) => c.esFundamental);
        if (filtroEstado !== "todos" && estado !== filtroEstado) return false;
        if (filtroFundamental !== "todos" && fundamental !== (filtroFundamental === "true")) return false;
        if (search && !ruta.toLowerCase().includes(search.toLowerCase())) return false;
        return true;
      })
      .map(([ruta, ubicacion]) => ({ ruta, ubicacion }));
  }, [mapa, selectedCerebro, filtroEstado, filtroFundamental, search]);

  const toggleExpand = (ruta: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(ruta)) next.delete(ruta);
      else next.add(ruta);
      return next;
    });
  };

  const getIncumplimientosRuta = (ruta: string) => incumplimientos.filter((i) => i.ruta === ruta);

  if (!userId && !loading) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-sm text-white/60">
        Inicia sesión para ver el mapa de copias de tus cerebros.
      </div>
    );
  }

  return (
    <div className="space-y-6 p-1">
      <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/15 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-cyan-500 to-emerald-600">
            <Layers className="h-5 w-5 text-white" />
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-cyan-50">Mapa de copias · Estado de ubicaciones</span>
            <span className="text-[11px] text-cyan-300/70">
              Dónde vive cada carpeta de tus cerebros, cuántas copias hay y avisos de copia única.
            </span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <select
              value={selectedCerebro}
              onChange={(e) => setSelectedCerebro(e.target.value)}
              className="h-9 w-56 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white"
            >
              {cerebros.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
              {cerebros.length === 0 && <option value="">Sin cerebros</option>}
            </select>
            <Button size="sm" variant="outline" className="gap-2 border-cyan-500/30 text-cyan-100" onClick={load} disabled={loading}>
              <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Actualizar
            </Button>
          </div>
        </div>
      </div>

      {/* Resumen y avisos globales */}
      {resumen && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          <Card className="border-emerald-500/20 bg-emerald-950/10">
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span className="text-xs text-emerald-300">En línea</span>
              </div>
              <div className="text-2xl font-bold text-emerald-100">{resumen.carpetasEnLinea}</div>
            </CardContent>
          </Card>
          <Card className="border-amber-500/20 bg-amber-950/10">
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-400" />
                <span className="text-xs text-amber-300">Fuera de línea</span>
              </div>
              <div className="text-2xl font-bold text-amber-100">{resumen.carpetasFueraDeLinea}</div>
            </CardContent>
          </Card>
          <Card className="border-red-500/20 bg-red-950/10">
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <X className="h-4 w-4 text-red-400" />
                <span className="text-xs text-red-300">Sin copias</span>
              </div>
              <div className="text-2xl font-bold text-red-100">{resumen.carpetasSinCopias}</div>
            </CardContent>
          </Card>
          <Card className="border-red-500/30 bg-red-950/15">
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 text-red-400" />
                <span className="text-xs text-red-300">Incumplen 2 copias</span>
              </div>
              <div className="text-2xl font-bold text-red-100">{resumen.incumplimientosDosCopias}</div>
            </CardContent>
          </Card>
          <Card className="border-amber-500/30 bg-amber-950/15">
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-amber-400" />
                <span className="text-xs text-amber-300">Solo en extraíble</span>
              </div>
              <div className="text-2xl font-bold text-amber-100">{resumen.advertenciasExtraibleUnico}</div>
            </CardContent>
          </Card>
          <Card className="border-cyan-500/20 bg-cyan-950/10">
            <CardContent className="p-3">
              <div className="flex items-center gap-2">
                <FolderKanban className="h-4 w-4 text-cyan-400" />
                <span className="text-xs text-cyan-300">Total carpetas</span>
              </div>
              <div className="text-2xl font-bold text-cyan-100">{resumen.totalCarpetas}</div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Avisos de incumplimiento global */}
      {incumplimientos.length > 0 && (
        <Alert className="border-red-500/30 bg-red-950/20">
          <AlertCircle className="h-4 w-4 text-red-400" />
          <AlertDescription className="text-sm text-red-100/90">
            <strong>{incumplimientos.length} incumplimiento(s) de la regla de 2 copias:</strong>
            <ul className="mt-1 list-disc list-inside space-y-0.5">
              {incumplimientos.slice(0, 3).map((inc, i) => (
                <li key={i} className="text-[11px]">{inc.mensaje}</li>
              ))}
              {incumplimientos.length > 3 && <li className="text-[11px] text-white/60">...y {incumplimientos.length - 3} más</li>}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Filtros */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-white/40" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar carpeta..."
            className="w-48 border-white/15 bg-black/30 text-white placeholder:text-white/30"
          />
        </div>
        <Separator className="h-6 w-px bg-white/10" />
        <div className="flex items-center gap-1.5">
          <Filter className="h-3.5 w-3.5 text-white/40" />
          <select value={filtroEstado} onChange={(e) => setFiltroEstado(e.target.value as EstadoCarpeta | "todos")} className="h-8 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white">
            <option value="todos">Todos los estados</option>
            <option value="en_linea">En línea</option>
            <option value="fuera_de_linea">Fuera de línea</option>
            <option value="sin_copias">Sin copias</option>
          </select>
        </div>
        <div className="flex items-center gap-1.5">
          <select value={filtroFundamental} onChange={(e) => setFiltroFundamental(e.target.value as "todos" | "true" | "false")} className="h-8 rounded-md border border-white/15 bg-black/30 px-2 text-xs text-white">
            <option value="todos">Todas</option>
            <option value="true">Solo fundamentales</option>
            <option value="false">Solo no fundamentales</option>
          </select>
        </div>
      </div>

      {/* Lista de carpetas */}
      <div className="space-y-2">
        {carpetasFiltradas.length === 0 ? (
          <div className="rounded-xl border border-white/10 bg-white/5 p-6 text-center text-sm text-white/50">
            No hay carpetas que coincidan con los filtros.
          </div>
        ) : (
          carpetasFiltradas.map(({ ruta, ubicacion }) => {
            const estado = obtenerEstadoCarpeta(mapa, ruta);
            const fundamental = ubicacion.copias.some((c) => c.esFundamental);
            const incRuta = getIncumplimientosRuta(ruta);
            const isExpanded = expanded.has(ruta);
            const estadoConfig = ESTADO_COLORES[estado];

            return (
              <Card key={ruta} className={cn("border-white/10 bg-white/5 overflow-hidden", fundamental && "border-violet-500/20")}>
                <CardHeader className="p-3 pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => toggleExpand(ruta)} className="text-white/40 hover:text-white/70 p-1">
                      {isExpanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                    </button>
                    <FolderKanban className="h-4 w-4 text-white/60" />
                    <span className="truncate flex-1 text-sm font-medium text-white">{ruta || "/"}</span>
                    {fundamental && (
                      <Badge variant="outline" className="border-violet-400/40 text-[9px] text-violet-300">
                        <Shield className="mr-1 h-2.5 w-2.5" /> Fundamental
                      </Badge>
                    )}
                    <div className={cn("flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px]", estadoConfig.bg, estadoConfig.text)}>
                      <estadoConfig.icon className="h-2.5 w-2.5" />
                      {estado === "en_linea" ? "En línea" : estado === "fuera_de_linea" ? "Fuera de línea" : "Sin copias"}
                    </div>
                    <Badge variant="outline" className="border-white/15 text-[9px] text-white/50">
                      {ubicacion.copias.length} copia{ubicacion.copias.length !== 1 ? "s" : ""}
                    </Badge>
                  </div>
                </CardHeader>

                {isExpanded && (
                  <CardContent className="pt-2 pb-3">
                    <div className="space-y-2">
                      {ubicacion.copias.map((copia, i) => {
                        const Icon = TIPO_ICONOS[copia.almacenTipo] || HardDrive;
                        const modalidadColor = MODALIDAD_COLORES[copia.modalidad] || "slate";
                        return (
                          <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-black/20 p-2">
                            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/5">
                              <Icon className="h-4 w-4 text-white/60" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="truncate text-sm text-white">{copia.almacenNombre}</span>
                                <Badge variant="outline" className={cn("border-white/15 text-[9px] text-white/50", `text-${modalidadColor}-300 border-${modalidadColor}-400/30`)}>
                                  {copia.modalidad}
                                </Badge>
                                <Badge variant="outline" className={cn("text-[9px]", copia.enLinea ? "border-emerald-400/40 text-emerald-300" : "border-amber-400/40 text-amber-300")}>
                                  {copia.enLinea ? "En línea" : "Fuera de línea"}
                                </Badge>
                                {copia.esFundamental && (
                                  <Badge variant="outline" className="border-violet-400/40 text-[9px] text-violet-300">
                                    <Shield className="mr-1 h-2.5 w-2.5" />
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[10px] text-white/40 mt-0.5">
                                {copia.almacenTipo} · {copia.rutaEnAlmacen}
                              </div>
                            </div>
                            <div className="flex items-center gap-1">
                              {incRuta.length > 0 && (
                                <Badge variant="outline" className="border-red-400/40 text-[9px] text-red-300">
                                  <AlertCircle className="mr-1 h-2.5 w-2.5" /> {incRuta[0].tipo}
                                </Badge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {ubicacion.copias.length === 0 && (
                        <div className="text-center py-4 text-sm text-white/40">
                          Sin copias registradas. Arrastra un almacén aquí o configura un respaldo.
                        </div>
                      )}
                    </div>

                    {/* Avisos específicos de la carpeta */}
                    {incRuta.length > 0 && (
                      <div className="mt-3 space-y-1">
                        {incRuta.map((inc, i) => (
                          <Alert key={i} className="border-amber-500/30 bg-amber-950/20">
                            <AlertTriangle className="h-4 w-4 text-amber-400" />
                            <AlertDescription className="text-sm text-amber-100/90">{inc.mensaje}</AlertDescription>
                          </Alert>
                        ))}
                      </div>
                    )}

                    {/* Sugerencia de acción si solo una copia fundamental */}
                    {fundamental && ubicacion.copias.length === 1 && (
                      <div className="mt-3 rounded-lg border border-emerald-500/20 bg-emerald-950/10 p-3 text-sm">
                        <div className="flex items-start gap-2">
                          <Info className="mt-0.5 h-4 w-4 text-emerald-300" />
                          <div className="text-emerald-100/90">
                            <p className="font-medium">Esta carpeta fundamental tiene solo 1 copia.</p>
                            <p className="text-[11px] mt-1">Añade otro almacén (disco interno, NAS, nube) para cumplir la regla de 2 copias en medios distintos.</p>
                          </div>
                        </div>
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            );
          })
        )}
      </div>

      {/* Leyenda */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4 text-[11px] text-white/60">
        <p className="font-semibold text-white/80 mb-2">Leyenda</p>
        <div className="flex flex-wrap gap-4">
          <span className="flex items-center gap-1.5"><Shield className="h-3 w-3 text-violet-300" /> Fundamental = requiere ≥2 copias</span>
          <span className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3 text-emerald-300" /> En línea</span>
          <span className="flex items-center gap-1.5"><AlertTriangle className="h-3 w-3 text-amber-300" /> Fuera de línea</span>
          <span className="flex items-center gap-1.5"><X className="h-3 w-3 text-red-300" /> Sin copias</span>
          <span className="flex items-center gap-1.5"><AlertCircle className="h-3 w-3 text-red-300" /> Incumple 2 copias</span>
        </div>
        <p className="mt-2 text-white/50">
          Una carpeta "fuera de línea" se muestra así y no desaparece; vuelve a estar disponible cuando el medio se reconecta.
        </p>
      </div>
    </div>
  );
}

function ChevronRight({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

