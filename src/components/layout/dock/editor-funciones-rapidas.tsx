"use client";

/**
 * Editor de funciones rápidas del dock (Ola 1217b).
 * Ventana para elegir del catálogo de `funciones-basicas.ts` qué funciones se ven,
 * en qué zona del dock (izquierda, centro, derecha), su orden (arrastrar),
 * su icono y su acción; restaurar valores por defecto.
 * Diseño StarSeed (Trinity Liquid Crystal), claro y centrado.
 */

import { useCallback, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Check,
  GripVertical,
  LayoutGrid,
  MousePointer,
  PenLine,
  RotateCcw,
  Search,
  Settings,
  SlidersHorizontal,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import {
  CATALOGO_FUNCIONES_BASICAS,
  CONFIG_DEFAULTS,
  FUNCIONES_STORAGE_KEY,
  type AccionBasica,
  type ConfigFuncionBasica,
  type ZonaDock,
  getFuncionesZona,
  getIconoEfectivo,
  loadFuncionesBasicas,
  moverFuncion,
  normalizarConfigFunciones,
  resetFuncionesBasicas,
  saveFuncionesBasicas,
  setIconoPersonalizado,
  toggleVisible,
} from "@/lib/dock/funciones-basicas";

const ICONOS_LUCIDE: Record<string, LucideIcon> = {
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  RotateCw: ArrowRight,
  Clipboard: Search,
  PenLine,
  MousePointer,
  Camera: Search,
  Search,
  FileText: PenLine,
  LayoutGrid,
  GripVertical,
  ArrowUpDown,
  Settings,
  SlidersHorizontal,
  Check,
  X,
};

const ZONAS: ReadonlyArray<{ id: ZonaDock; etiqueta: string; icono: LucideIcon }> = [
  { id: "izquierda", etiqueta: "Izquierda", icono: ArrowLeft },
  { id: "centro", etiqueta: "Centro", icono: MousePointer },
  { id: "derecha", etiqueta: "Derecha", icono: ArrowRight },
];

type Pestana = "funciones" | "ajustes";

interface Props {
  abierto: boolean;
  alCerrar: () => void;
}

function IconoLucide({ nombre, tamaño = 18 }: { nombre: string; tamaño?: number }) {
  const Icono = ICONOS_LUCIDE[nombre] ?? LayoutGrid;
  return <Icono className={cn("shrink-0", `size-${tamaño}`)} aria-hidden />;
}

function FilaFuncion({
  config,
  catalogo,
  indice,
  total,
  zona,
  alMoverArriba,
  alMoverAbajo,
  alAlternarVisible,
  alCambiarIcono,
  alCambiarZona,
}: {
  config: ConfigFuncionBasica;
  catalogo: typeof CATALOGO_FUNCIONES_BASICAS[0];
  indice: number;
  total: number;
  zona: ZonaDock;
  alMoverArriba: () => void;
  alMoverAbajo: () => void;
  alAlternarVisible: () => void;
  alCambiarIcono: (icono: string | undefined) => void;
  alCambiarZona: (zona: ZonaDock) => void;
}) {
  const iconoEfectivo = getIconoEfectivo([config], config.id);

  return (
    <div
      className={cn(
        "flex items-center gap-3 rounded-xl px-3 py-2.5 ring-1 ring-white/10 transition-colors duration-150",
        "bg-gradient-to-r from-white/[0.04] to-white/[0.02]",
        config.visible ? "" : "opacity-50",
      )}
      data-funcion={config.id}
    >
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={alMoverArriba}
        disabled={indice === 0}
        aria-label="Mover arriba"
        title="Mover arriba"
        className="cursor-pointer opacity-60 hover:opacity-100 disabled:opacity-20"
      >
        <ArrowUpDown className="size-4 rotate-180" aria-hidden />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={alMoverAbajo}
        disabled={indice === total - 1}
        aria-label="Mover abajo"
        title="Mover abajo"
        className="cursor-pointer opacity-60 hover:opacity-100 disabled:opacity-20"
      >
        <ArrowUpDown className="size-4" aria-hidden />
      </Button>

      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/10 ring-1 ring-inset ring-white/10">
        <IconoLucide nombre={iconoEfectivo} tamaño={18} />
      </span>

      <div className="min-w-0 flex-1">
        <span className="block truncate font-medium text-sm">{catalogo.etiqueta}</span>
        <span className="block text-[11px] text-foreground/60 truncate">
          Acción: {catalogo.accion} · Zona: {zona}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <select
          value={config.iconoPersonalizado ?? ""}
          onChange={(e) => alCambiarIcono(e.target.value || undefined)}
          aria-label="Cambiar icono"
          className="rounded-lg bg-white/5 px-2 py-1 text-xs border border-white/10 focus:outline-none focus:ring-2 focus:ring-cyan-300/50"
        >
          <option value="">Predeterminado ({iconoEfectivo})</option>
          {Object.keys(ICONOS_LUCIDE).map((nombre) => (
            <option key={nombre} value={nombre}>
              {nombre}
            </option>
          ))}
        </select>

        <select
          value={zona}
          onChange={(e) => alCambiarZona(e.target.value as ZonaDock)}
          aria-label="Cambiar zona"
          className="rounded-lg bg-white/5 px-2 py-1 text-xs border border-white/10 focus:outline-none focus:ring-2 focus:ring-cyan-300/50"
        >
          {ZONAS.map((z) => (
            <option key={z.id} value={z.id}>
              {z.etiqueta}
            </option>
          ))}
        </select>

        <Switch
          checked={config.visible}
          onCheckedChange={alAlternarVisible}
          aria-label={config.visible ? `Desactivar ${catalogo.etiqueta}` : `Activar ${catalogo.etiqueta}`}
          className="cursor-pointer"
        />
      </div>
    </div>
  );
}

function SeccionZona({
  zona,
  configs,
  catalogoPorId,
  alMover,
  alAlternarVisible,
  alCambiarIcono,
  alCambiarZona,
}: {
  zona: ZonaDock;
  configs: ConfigFuncionBasica[];
  catalogoPorId: Map<AccionBasica, typeof CATALOGO_FUNCIONES_BASICAS[0]>;
  alMover: (id: AccionBasica, zona: ZonaDock, orden: number) => void;
  alAlternarVisible: (id: AccionBasica) => void;
  alCambiarIcono: (id: AccionBasica, icono: string | undefined) => void;
  alCambiarZona: (id: AccionBasica, zona: ZonaDock) => void;
}) {
  const visibles = configs.filter((c) => c.visible);
  const ocultas = configs.filter((c) => !c.visible);

  return (
    <section className="space-y-3" aria-label={`Zona ${zona}`}>
      <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-foreground/50">
        <IconoLucide nombre={ZONAS.find((z) => z.id === zona)!.icono.displayName ?? "LayoutGrid"} tamaño={16} />
        {ZONAS.find((z) => z.id === zona)!.etiqueta} ({visibles.length} visibles, {ocultas.length} ocultas)
      </h3>

      <div className="space-y-2" data-zona={zona}>
        {visibles.map((config, i) => {
          const catalogo = catalogoPorId.get(config.id)!;
          return (
            <FilaFuncion
              key={config.id}
              config={config}
              catalogo={catalogo}
              indice={i}
              total={visibles.length}
              zona={zona}
              alMoverArriba={() => alMover(config.id, zona, i - 1)}
              alMoverAbajo={() => alMover(config.id, zona, i + 1)}
              alAlternarVisible={() => alAlternarVisible(config.id)}
              alCambiarIcono={(icono) => alCambiarIcono(config.id, icono)}
              alCambiarZona={(z) => alCambiarZona(config.id, z)}
            />
          );
        })}
        {visibles.length === 0 && (
          <p className="text-center text-sm text-foreground/40 py-4">Sin funciones visibles en esta zona</p>
        )}
      </div>

      {ocultas.length > 0 && (
        <details className="group">
          <summary className="flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-foreground/60 hover:text-foreground/80 cursor-pointer">
            <ArrowRight className="size-4 shrink-0 transition-transform group-open:rotate-90" aria-hidden />
            {ocultas.length} función{ocultas.length !== 1 ? "es" : ""} oculta{ocultas.length !== 1 ? "s" : ""}
          </summary>
          <div className="mt-2 space-y-2 pl-6 border-l border-white/10">
            {ocultas.map((config) => {
              const catalogo = catalogoPorId.get(config.id)!;
              return (
                <div
                  key={config.id}
                  className="flex items-center gap-3 rounded-xl px-3 py-2 opacity-50 bg-white/[0.02] ring-1 ring-white/5"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-white/5 ring-1 ring-inset ring-white/5">
                    <IconoLucide nombre={getIconoEfectivo([config], config.id)} tamaño={16} />
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium text-sm">{catalogo.etiqueta}</span>
                  <Switch
                    checked={false}
                    onCheckedChange={() => alAlternarVisible(config.id)}
                    aria-label={`Activar ${catalogo.etiqueta}`}
                    className="cursor-pointer"
                  />
                </div>
              );
            })}
          </div>
        </details>
      )}
    </section>
  );
}

export function EditorFuncionesRapidas({ abierto, alCerrar }: Props) {
  const [config, setConfig] = useState<ConfigFuncionBasica[]>(() => {
    if (typeof window === "undefined") return CONFIG_DEFAULTS.map((c) => ({ ...c }));
    const raw = window.localStorage.getItem(FUNCIONES_STORAGE_KEY);
    const { config: loaded } = normalizarConfigFunciones(raw);
    return loaded;
  });
  const [pestana, setPestana] = useState<Pestana>("funciones");
  const [pidiendoConfirmacion, setPidiendoConfirmacion] = useState(false);

  const catalogoPorId = useMemo(
    () => new Map(CATALOGO_FUNCIONES_BASICAS.map((f) => [f.id, f])),
    []
  );

  const alMover = useCallback((id: AccionBasica, zona: ZonaDock, orden: number) => {
    setConfig((actual) => moverFuncion(actual, id, zona, orden));
  }, []);

  const alAlternarVisible = useCallback((id: AccionBasica) => {
    setConfig((actual) => toggleVisible(actual, id));
  }, []);

  const alCambiarIcono = useCallback((id: AccionBasica, icono: string | undefined) => {
    setConfig((actual) => setIconoPersonalizado(actual, id, icono));
  }, []);

  const alCambiarZona = useCallback((id: AccionBasica, zona: ZonaDock) => {
    setConfig((actual) => {
      const item = actual.find((c) => c.id === id);
      if (!item) return actual;
      return moverFuncion(actual, id, zona, item.orden);
    });
  }, []);

  const restaurarDefaults = useCallback(() => {
    setConfig(CONFIG_DEFAULTS.map((c) => ({ ...c })));
    resetFuncionesBasicas();
    toast.success("Valores por defecto restaurados");
    setPidiendoConfirmacion(false);
  }, []);

  const intentarCerrar = () => {
    const hayCambios = JSON.stringify(config) !== JSON.stringify(CONFIG_DEFAULTS);
    if (hayCambios) setPidiendoConfirmacion(true);
    else alCerrar();
  };

  const guardar = useCallback(() => {
    saveFuncionesBasicas(config);
    toast.success("Configuración guardada");
    alCerrar();
  }, [config, alCerrar]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <>
      <div
        data-dock-menu-telon=""
        className="fixed inset-0 z-[88] cursor-default bg-black/20"
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          intentarCerrar();
        }}
        onContextMenu={(e) => e.preventDefault()}
        aria-hidden
      />
      <Dialog open={abierto} onOpenChange={(a) => { if (!a) intentarCerrar(); }}>
        <DialogContent className="max-h-[90dvh] max-w-4xl p-4 sm:p-6" aria-describedby="editor-funciones-descripcion">
          <div className="space-y-4" data-editor-funciones-rapidas="">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 pr-10">
                <Settings className="size-5 text-cyan-300" aria-hidden />
                Editor de funciones rápidas
              </DialogTitle>
              <DialogDescription id="editor-funciones-descripcion">
                Elige qué funciones se ven en el dock, su zona, orden e icono.
              </DialogDescription>
            </DialogHeader>

            <div role="tablist" aria-label="Secciones del editor" className="grid grid-cols-2 gap-1 rounded-full bg-black/25 p-1 ring-1 ring-white/10">
              {[
                { id: "funciones", texto: "Funciones", icono: <SlidersHorizontal className="size-4" aria-hidden /> },
                { id: "ajustes", texto: "Ajustes", icono: <Settings className="size-4" aria-hidden /> },
              ].map((p) => (
                <button
                  key={p.id}
                  id={`tab-${p.id}`}
                  role="tab"
                  type="button"
                  aria-selected={pestana === p.id}
                  aria-controls={`panel-${p.id}`}
                  onClick={() => setPestana(p.id as Pestana)}
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-full px-1.5 text-xs font-medium transition-colors duration-150 motion-reduce:transition-none",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300",
                    pestana === p.id
                      ? "bg-cyan-400/20 text-cyan-100 ring-1 ring-cyan-300/50"
                      : "text-muted-foreground hover:bg-white/10 hover:text-foreground",
                  )}
                >
                  {p.icono}<span className="truncate">{p.texto}</span>
                </button>
              ))}
            </div>

            <div role="tabpanel" id={`panel-${pestana}`} aria-labelledby={`tab-${pestana}`} className="space-y-4">
              {pestana === "funciones" && (
                <div className="space-y-6 max-h-[60vh] overflow-y-auto overscroll-contain pr-1">
                  {ZONAS.map((z) => (
                    <SeccionZona
                      key={z.id}
                      zona={z.id}
                      configs={getFuncionesZona(config, z.id).concat(
                        config.filter((c) => c.zona === z.id && !c.visible)
                      )}
                      catalogoPorId={catalogoPorId}
                      alMover={alMover}
                      alAlternarVisible={alAlternarVisible}
                      alCambiarIcono={alCambiarIcono}
                      alCambiarZona={alCambiarZona}
                    />
                  ))}
                </div>
              )}

              {pestana === "ajustes" && (
                <div className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <h4 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-cyan-200/80">
                    <LayoutGrid className="size-4" aria-hidden /> Restablecer
                  </h4>
                  <p className="text-sm text-foreground/70">
                    Vuelve a la configuración inicial: atrás, deshacer, rehacer, portapapeles y editor a la izquierda;
                    el resto apagadas en sus zonas por defecto.
                  </p>
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setPidiendoConfirmacion(true)}
                    className="cursor-pointer w-full justify-start"
                  >
                    <RotateCcw className="size-4" aria-hidden /> Restaurar valores por defecto
                  </Button>
                </div>
              )}
            </div>

            {pidiendoConfirmacion && (
              <div
                role="alertdialog"
                aria-label="Confirmar restauración"
                className="flex flex-col gap-3 rounded-xl bg-amber-400/10 p-4 ring-1 ring-amber-300/25 sm:flex-row sm:items-center sm:justify-between"
              >
                <p className="text-sm text-amber-50/90">
                  Se perderán tus personalizaciones (visibilidad, zonas, orden, iconos). ¿Continuar?
                </p>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setPidiendoConfirmacion(false)} className="cursor-pointer">
                    Cancelar
                  </Button>
                  <Button type="button" variant="destructive" onClick={restaurarDefaults} className="cursor-pointer">
                    <Check className="size-4" aria-hidden /> Confirmar restauración
                  </Button>
                </div>
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 border-t border-white/10 pt-3 sm:flex-row sm:justify-end">
              <Button type="button" variant="ghost" onClick={intentarCerrar} className="cursor-pointer">
                <X className="size-4" aria-hidden /> Cerrar sin guardar
              </Button>
              <Button type="button" onClick={guardar} className="cursor-pointer">
                <Check className="size-4" aria-hidden /> Guardar y cerrar
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>,
    document.body,
  );
}

export default EditorFuncionesRapidas;