"use client";

/**
 * EdificiosPagina — Página principal de Edificios (EDI1205B · fase E2).
 * Lista de edificios, creación/renombrado, pisos como grafo y tablero 2D.
 * Identidad Trinity Liquid Crystal, accesible, móvil, modo eco.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Building2,
  Plus,
  Edit2,
  Trash2,
  GitBranch,
  LayoutGrid,
  Settings,
  Eye,
  Lock,
  Unlock,
  Play,
  ChevronDown,
  ChevronRight,
  X,
  Search,
  FolderOpen,
  FileText,
  BarChart2,
  PenTool,
} from "lucide-react";
import {
  crearEdificio,
  renombrarEdificio,
  agregarPiso,
  quitarPiso,
  renombrarPiso,
  actualizarPiso,
  agregarVinculo,
  quitarVinculo,
  vecinosDePiso,
  validarEdificio,
  type Edificio,
  type Piso,
  type Vinculo,
  type EntradaCrearPiso,
  type ParchePiso,
  type EntradaCrearVinculo,
  type OrigenDestino,
  type TipoVinculo,
} from "@/lib/edificios/modelo";
import {
  asignar,
  resumirAsignacion,
  pisosSinAsignar,
  type CapaTransmision,
} from "@/lib/edificios/asignacion";
import { edificioMetaGenesis, edificioGenesis, edificioPoliGenesis } from "@/lib/edificios/plantillas";
import { fuentesParaPiso, CATALOGO_FUENTES, formatearMetadatos, type DefinicionFuente } from "@/lib/edificios/fuentes";
import PisosGrafo from "./pisos-grafo";
import PisoTablero from "./piso-tablero";

const CLAVE_STORAGE = "starseed.edificios.v1";
const DUENO_POR_DEFECTO = "usuario-local";

const EDIFICIOS_POR_DEFECTO = (ahora: number) => [
  edificioMetaGenesis(DUENO_POR_DEFECTO, ahora),
  edificioGenesis(DUENO_POR_DEFECTO, ahora),
  edificioPoliGenesis(DUENO_POR_DEFECTO, ahora),
];

function cargarEdificios(): Edificio[] {
  if (typeof window === "undefined") return [];
  try {
    const guardado = localStorage.getItem(CLAVE_STORAGE);
    if (guardado) {
      const parsed = JSON.parse(guardado);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    /* ignora errores de parseo */
  }
  const ahora = Date.now();
  const porDefecto = EDIFICIOS_POR_DEFECTO(ahora);
  localStorage.setItem(CLAVE_STORAGE, JSON.stringify(porDefecto));
  return porDefecto;
}

function guardarEdificios(edificios: Edificio[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(CLAVE_STORAGE, JSON.stringify(edificios));
}

export default function EdificiosPagina() {
  const [edificios, setEdificios] = useState<Edificio[]>([]);
  const [loading, setLoading] = useState(true);
  const [edificioActivoId, setEdificioActivoId] = useState<string | null>(null);
  const [vistaPisos, setVistaPisos] = useState<"grafo" | "tablero">("grafo");
  const [pisoSeleccionadoId, setPisoSeleccionadoId] = useState<string | null>(null);

  const [creandoEdificio, setCreandoEdificio] = useState(false);
  const [nombreNuevoEdificio, setNombreNuevoEdificio] = useState("");
  const [editandoEdificioId, setEditandoEdificioId] = useState<string | null>(null);
  const [nombreEditEdificio, setNombreEditEdificio] = useState("");

  const [creandoPiso, setCreandoPiso] = useState(false);
  const [nombreNuevoPiso, setNombreNuevoPiso] = useState("");
  const [funcionNuevoPiso, setFuncionNuevoPiso] = useState<EntradaCrearPiso["funcion"]>("libre");
  const [editandoPisoId, setEditandoPisoId] = useState<string | null>(null);
  const [nombreEditPiso, setNombreEditPiso] = useState("");

  const [creandoVinculo, setCreandoVinculo] = useState(false);
  const [vinculoOrigen, setVinculoOrigen] = useState<OrigenDestino | null>(null);
  const [vinculoTipo, setVinculoTipo] = useState<TipoVinculo>("contiene");

  const [modoEco, setModoEco] = useState(false);

  useEffect(() => {
    const datos = cargarEdificios();
    setEdificios(datos);
    if (datos.length > 0 && !edificioActivoId) {
      setEdificioActivoId(datos[0].id);
    }
    setLoading(false);
  }, [edificioActivoId]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      setModoEco(mediaQuery.matches);
      const handler = (e: MediaQueryListEvent) => setModoEco(e.matches);
      mediaQuery.addEventListener("change", handler);
      return () => mediaQuery.removeEventListener("change", handler);
    }
  }, []);

  const edificioActivo = useMemo(
    () => edificios.find((e) => e.id === edificioActivoId) || null,
    [edificios, edificioActivoId]
  );

  const pisoSeleccionado = useMemo(
    () => edificioActivo?.pisos.find((p) => p.id === pisoSeleccionadoId) || null,
    [edificioActivo, pisoSeleccionadoId]
  );

  const handleCrearEdificio = useCallback(() => {
    const nombre = nombreNuevoEdificio.trim();
    if (!nombre) return;
    const ahora = Date.now();
    const nuevo = crearEdificio({ nombre, dueno: DUENO_POR_DEFECTO, ambito: "libre" }, ahora);
    const actualizados = [...edificios, nuevo];
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    setEdificioActivoId(nuevo.id);
    setCreandoEdificio(false);
    setNombreNuevoEdificio("");
    toast.success(`Edificio «${nombre}» creado.`);
  }, [edificios, nombreNuevoEdificio]);

  const handleRenombrarEdificio = useCallback((id: string, nuevoNombre: string) => {
    const nombre = nuevoNombre.trim();
    if (!nombre) return;
    const actualizados = edificios.map((e) =>
      e.id === id ? renombrarEdificio(e, nombre) : e
    );
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    setEditandoEdificioId(null);
    toast.success(`Edificio renombrado a «${nombre}».`);
  }, [edificios]);

  const handleEliminarEdificio = useCallback((id: string) => {
    const actualizados = edificios.filter((e) => e.id !== id);
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    if (edificioActivoId === id) {
      setEdificioActivoId(actualizados[0]?.id || null);
    }
    toast.success("Edificio eliminado.");
  }, [edificios, edificioActivoId]);

  const handleCrearPiso = useCallback(() => {
    if (!edificioActivo) return;
    const nombre = nombreNuevoPiso.trim() || "Piso nuevo";
    const ahora = Date.now();
    const actualizado = agregarPiso(edificioActivo, {
      nombre,
      funcion: funcionNuevoPiso,
      descripcion: "",
      vista: "2d",
    }, ahora);
    const actualizados = edificios.map((e) => (e.id === edificioActivo.id ? actualizado : e));
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    setCreandoPiso(false);
    setNombreNuevoPiso("");
    setFuncionNuevoPiso("libre");
    toast.success(`Piso «${nombre}» creado.`);
  }, [edificioActivo, edificios, nombreNuevoPiso, funcionNuevoPiso]);

  const handleRenombrarPiso = useCallback((edificioId: string, pisoId: string, nuevoNombre: string) => {
    const nombre = nuevoNombre.trim();
    if (!nombre) return;
    const actualizados = edificios.map((e) =>
      e.id === edificioId ? renombrarPiso(e, pisoId, nombre) : e
    );
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    setEditandoPisoId(null);
    toast.success(`Piso renombrado a «${nombre}».`);
  }, [edificios]);

  const handleEliminarPiso = useCallback((edificioId: string, pisoId: string) => {
    const actualizados = edificios.map((e) =>
      e.id === edificioId ? quitarPiso(e, pisoId) : e
    );
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    if (pisoSeleccionadoId === pisoId) setPisoSeleccionadoId(null);
    toast.success("Piso eliminado.");
  }, [edificios, pisoSeleccionadoId]);

  const handleActualizarPiso = useCallback((edificioId: string, pisoId: string, parche: ParchePiso) => {
    const actualizados = edificios.map((e) =>
      e.id === edificioId ? actualizarPiso(e, pisoId, parche) : e
    );
    setEdificios(actualizados);
    guardarEdificios(actualizados);
  }, [edificios]);

  const handleCrearVinculo = useCallback((origen: OrigenDestino, destino: OrigenDestino, tipo: TipoVinculo) => {
    if (!edificioActivo) return;
    const ahora = Date.now();
    const actualizado = agregarVinculo(edificioActivo, { tipo, origen, destino }, ahora);
    const actualizados = edificios.map((e) => (e.id === edificioActivo.id ? actualizado : e));
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    setCreandoVinculo(false);
    setVinculoOrigen(null);
    toast.success(`Vínculo «${tipo}» creado.`);
  }, [edificioActivo, edificios]);

  const handleEliminarVinculo = useCallback((vinculoId: string) => {
    if (!edificioActivo) return;
    const actualizado = quitarVinculo(edificioActivo, vinculoId);
    const actualizados = edificios.map((e) => (e.id === edificioActivo.id ? actualizado : e));
    setEdificios(actualizados);
    guardarEdificios(actualizados);
    toast.success("Vínculo eliminado.");
  }, [edificioActivo, edificios]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="flex items-center gap-3 text-cyan-300">
          <Building2 className="h-6 w-6 animate-pulse" />
          <span className="text-sm">Cargando edificios…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6" role="main" aria-label="Gestión de edificios">
      {/* Selector de edificio */}
      <div className="rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-tr from-cyan-500 to-fuchsia-600">
            <Building2 className="h-5 w-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <label className="block text-sm font-semibold text-cyan-50">Edificio activo</label>
            <select
              value={edificioActivoId || ""}
              onChange={(e) => setEdificioActivoId(e.target.value || null)}
              className="mt-1 w-full max-w-xs rounded-md border border-white/15 bg-black/30 px-3 py-2 text-sm text-white"
              aria-label="Seleccionar edificio"
            >
              {edificios.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre} {e.ambito !== "libre" && `(${e.ambito})`}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <Button
              size="sm"
              variant="outline"
              className="gap-2 border-cyan-500/30 text-cyan-100"
              onClick={() => setCreandoEdificio(true)}
            >
              <Plus className="h-4 w-4" /> Nuevo edificio
            </Button>
          </div>
        </div>

        {/* Crear edificio */}
        {creandoEdificio && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Input
              value={nombreNuevoEdificio}
              onChange={(e) => setNombreNuevoEdificio(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleCrearEdificio()}
              placeholder="Nombre del nuevo edificio"
              className="flex-1 min-w-[200px] border-white/15 bg-black/30 text-white placeholder:text-white/30"
              autoFocus
            />
            <Button size="sm" className="gap-2 bg-cyan-600" onClick={handleCrearEdificio}>
              Crear
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setCreandoEdificio(false)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}

        {/* Editar edificio */}
        {editandoEdificioId && edificioActivo && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Input
              value={nombreEditEdificio}
              onChange={(e) => setNombreEditEdificio(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleRenombrarEdificio(editandoEdificioId, nombreEditEdificio)}
              className="flex-1 min-w-[200px] border-white/15 bg-black/30 text-white"
              autoFocus
            />
            <Button size="sm" className="gap-2 bg-cyan-600" onClick={() => handleRenombrarEdificio(editandoEdificioId, nombreEditEdificio)}>
              Guardar
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setEditandoEdificioId(null)}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        )}
      </div>

      {edificioActivo && (
        <>
          {/* Acciones del edificio activo */}
          <div className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-lg font-semibold text-white">{edificioActivo.nombre}</h2>
              <Badge variant="outline" className="border-cyan-400/40 text-cyan-300">
                {edificioActivo.ambito}
              </Badge>
              {edificioActivo.descripcion && (
                <span className="text-sm text-white/50 ml-2">{edificioActivo.descripcion}</span>
              )}

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2 border-white/15 text-white/80"
                  onClick={() => {
                    setEditandoEdificioId(edificioActivo.id);
                    setNombreEditEdificio(edificioActivo.nombre);
                  }}
                >
                  <Edit2 className="h-4 w-4" /> Renombrar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-2 border-fuchsia-500/30 text-fuchsia-200"
                  onClick={() => setCreandoPiso(true)}
                >
                  <Plus className="h-4 w-4" /> Añadir piso
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5 text-white/60"
                  onClick={() => handleEliminarEdificio(edificioActivo.id)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>

            {/* Crear piso */}
            {creandoPiso && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Input
                  value={nombreNuevoPiso}
                  onChange={(e) => setNombreNuevoPiso(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleCrearPiso()}
                  placeholder="Nombre del piso"
                  className="min-w-[180px] border-white/15 bg-black/30 text-white placeholder:text-white/30"
                  autoFocus
                />
                <select
                  value={funcionNuevoPiso}
                  onChange={(e) => setFuncionNuevoPiso(e.target.value as EntradaCrearPiso["funcion"])}
                  className="rounded-md border border-white/15 bg-black/30 px-3 py-2 text-sm text-white"
                  aria-label="Función del piso"
                >
                  <option value="contenidos">Contenidos</option>
                  <option value="nodos">Nodos</option>
                  <option value="servidores">Servidores</option>
                  <option value="recursos">Recursos</option>
                  <option value="operaciones">Operaciones</option>
                  <option value="desarrollo">Desarrollo</option>
                  <option value="comunidad">Comunidad</option>
                  <option value="libre">Libre</option>
                </select>
                <Button size="sm" className="gap-2 bg-cyan-600" onClick={handleCrearPiso}>
                  Crear piso
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setCreandoPiso(false)}>
                  <X className="h-4 w-4" />
                </Button>
              </div>
            )}

            {/* Tabs: Grafo / Tablero */}
            <Tabs value={vistaPisos} onValueChange={(v: string) => setVistaPisos(v as "grafo" | "tablero")} className="mt-4">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="grafo">
                  <GitBranch className="mr-2 h-4 w-4" /> Grafo de pisos
                </TabsTrigger>
                <TabsTrigger value="tablero">
                  <LayoutGrid className="mr-2 h-4 w-4" /> Tablero 2D
                </TabsTrigger>
              </TabsList>

              <TabsContent value="grafo" className="mt-4">
                <PisosGrafo
                  edificio={edificioActivo}
                  pisoSeleccionadoId={pisoSeleccionadoId}
                  onPisoSeleccionado={setPisoSeleccionadoId}
                  onCrearVinculo={setVinculoOrigen}
                  onEliminarVinculo={handleEliminarVinculo}
                  modoEco={modoEco}
                />
              </TabsContent>

              <TabsContent value="tablero" className="mt-4">
                {pisoSeleccionado ? (
                  <PisoTablero
                    piso={pisoSeleccionado}
                    fuentesDisponibles={fuentesParaPiso(pisoSeleccionado.funcion)}
                    onActualizarPiso={(parche: ParchePiso) => handleActualizarPiso(edificioActivo.id, pisoSeleccionado.id, parche)}
                    modoEco={modoEco}
                  />
                ) : (
                  <div className="rounded-xl border border-white/10 bg-white/5 p-8 text-center">
                    <GitBranch className="mx-auto h-12 w-12 text-white/30" />
                    <p className="mt-3 text-white/60">Selecciona un piso en la vista Grafo para ver su tablero 2D.</p>
                    <p className="mt-1 text-sm text-white/40">Los pisos se muestran como nodos conectados por sus vínculos.</p>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </div>
        </>
      )}

      {/* Lista de todos los edificios */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <div className="mb-3 flex items-center gap-2 text-[11px] uppercase tracking-widest text-cyan-300/60">
          <Building2 className="h-3.5 w-3.5" /> Tus edificios ({edificios.length})
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {edificios.map((edf) => {
            const esActivo = edf.id === edificioActivoId;
            return (
              <div
                key={edf.id}
                className={cn(
                  "rounded-xl border p-3 transition-colors",
                  esActivo
                    ? "border-cyan-500/40 bg-cyan-950/20"
                    : "border-white/10 bg-white/5 hover:border-white/20"
                )}
              >
                <div className="flex items-start gap-2">
                  <div
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-lg",
                      edf.ambito === "metagenesis" && "bg-gradient-to-tr from-fuchsia-500 to-cyan-500",
                      edf.ambito === "genesis" && "bg-gradient-to-tr from-cyan-500 to-emerald-500",
                      edf.ambito === "poligenesis" && "bg-gradient-to-tr from-emerald-500 to-amber-500",
                      edf.ambito === "libre" && "bg-gradient-to-tr from-white/20 to-white/5"
                    )}
                  >
                    <Building2 className="h-4 w-4 text-white" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium text-white">{edf.nombre}</span>
                      <Badge variant="outline" className="border-white/15 text-[9px] text-white/50">
                        {edf.ambito}
                      </Badge>
                    </div>
                    <p className="mt-1 text-[11px] text-white/45">
                      {edf.pisos.length} pisos ·
                      {edf.vinculos.length} vínculos{edf.pisos.length > 0 && ` · ${resumirAsignacion(edf.pisos[0])}`}
                      {pisosSinAsignar({ pisos: edf.pisos }).length > 0 && <Badge variant="outline" className="text-[8px] ml-1 text-red-400">⚠ {pisosSinAsignar({ pisos: edf.pisos }).length}</Badge>}
                    </p>
                    {edf.descripcion && <p className="mt-1 line-clamp-2 text-[11px] text-white/40">{edf.descripcion}</p>}
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    variant={esActivo ? "default" : "outline"}
                    className="h-7 gap-1.5"
                    onClick={() => setEdificioActivoId(edf.id)}
                    disabled={esActivo}
                  >
                    {esActivo ? <Eye className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />} {esActivo ? "Activo" : "Activar"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1.5 text-white/60"
                    onClick={() => {
                      setEditandoEdificioId(edf.id);
                      setNombreEditEdificio(edf.nombre);
                    }}
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 gap-1.5 text-white/60"
                    onClick={() => handleEliminarEdificio(edf.id)}
                    disabled={edificios.length <= 1}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Entradas desde Cerebros, MetaGenesis, Genesis, PoliGenesis */}
      <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/10 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <FolderOpen className="h-4 w-4 text-emerald-300" />
          <span className="text-sm font-semibold text-emerald-50">Entradas rápidas</span>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            className="gap-2 border-emerald-500/30 text-emerald-100"
            onClick={() => {
              const mg = edificios.find((e) => e.ambito === "metagenesis");
              if (mg) setEdificioActivoId(mg.id);
            }}
          >
            <Building2 className="h-3.5 w-3.5" /> MetaGenesis
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-2 border-cyan-500/30 text-cyan-100"
            onClick={() => {
              const g = edificios.find((e) => e.ambito === "genesis");
              if (g) setEdificioActivoId(g.id);
            }}
          >
            <Building2 className="h-3.5 w-3.5" /> Genesis
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="gap-2 border-amber-500/30 text-amber-100"
            onClick={() => {
              const pg = edificios.find((e) => e.ambito === "poligenesis");
              if (pg) setEdificioActivoId(pg.id);
            }}
          >
            <Building2 className="h-3.5 w-3.5" /> PoliGenesis
          </Button>
          <a
            href="/cerebros"
            className="inline-flex items-center gap-2 rounded-md border border-white/15 px-3 py-1.5 text-sm text-white/80 hover:bg-white/5"
          >
            <LayoutGrid className="h-3.5 w-3.5" /> Cerebros
          </a>
        </div>
      </div>

      {/* Modo eco */}
      <div className="rounded-xl border border-white/10 bg-white/5 p-4">
        <label className="flex items-center gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={modoEco}
            onChange={(e) => setModoEco(e.target.checked)}
            className="h-4 w-4 rounded border-white/20 bg-black/30 text-cyan-500 focus:ring-cyan-500"
          />
          <span className="text-sm text-white/80">Modo eco (sin animación continua)</span>
          <span className="ml-auto text-[11px] text-white/40">
            {modoEco ? "Activado (prefers-reduced-motion)" : "Desactivado"}
          </span>
        </label>
      </div>
    </div>
  );
}
