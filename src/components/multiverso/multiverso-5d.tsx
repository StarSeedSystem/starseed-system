"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { cn } from "@/lib/utils";
import { Layers, Clock, SlidersHorizontal, Eye, Target, Compass, Info } from "lucide-react";
import { SelectorPerspectiva, type PerspectivaRelativa } from "./perspectiva";
import { filtrarGrafoPorCapas, generarCapasDesdeGrafo, obtenerNodoCentral, type CapaVisible, type DatosMultiverso } from "./utils";
import type { Grafo4D, Nodo } from "@/lib/ramas4d/modelo";
import type { ResultadoPlantilla } from "@/lib/ramas4d/plantillas/todas";

const COMPROBANDO = "Comprobando si este dispositivo puede dibujar 3D…";
const SIN_WEBGL = "Este navegador no ofrece WebGL: el multiverso 3D no se puede dibujar. Prueba otro navegador o activa la aceleración gráfica.";

const Canvas3D = dynamic(
  () => import("./multiverso-5d-canvas").then((m) => m.Multiverso5DCanvas),
  { ssr: false, loading: () => <div className="h-full w-full flex items-center justify-center" role="status">{COMPROBANDO}</div> },
);

function hayWebgl(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const lienzo = document.createElement("canvas");
    return Boolean(lienzo.getContext("webgl2") ?? lienzo.getContext("webgl"));
  } catch {
    return false;
  }
}

export interface Multiverso5DProps {
  datos: DatosMultiverso;
  perspectivaInicial?: PerspectivaRelativa;
  neuronaId?: string;
  className?: string;
}

export function Multiverso5D({
  datos,
  perspectivaInicial = "yo",
  neuronaId,
  className,
}: Multiverso5DProps) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [reducido, setReducido] = useState(false);
  const [perspectiva, setPerspectiva] = useState<PerspectivaRelativa>(perspectivaInicial);
  const [capasActivas, setCapasActivas] = useState<Set<string>>(new Set(datos.capas.map((c) => c.id)));
  const [velocidadTiempo, setVelocidadTiempo] = useState(1);
  const [tiempoActual, setTiempoActual] = useState(datos.ahora);
  const [nodoSeleccionado, setNodoSeleccionado] = useState<Nodo | null>(null);
  const [modoVuelo, setModoVuelo] = useState(false);
  const [panelDetalleAbierto, setPanelDetalleAbierto] = useState(false);
  const contenedorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setWebgl(hayWebgl());
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const aplicar = () => setReducido(mq.matches);
    aplicar();
    mq.addEventListener("change", aplicar);
    return () => mq.removeEventListener("change", aplicar);
  }, []);

  const grafoFiltrado = useMemo(
    () => filtrarGrafoPorCapas(datos.grafo, capasActivas, alcanceParaPerspectiva(perspectiva)),
    [datos.grafo, capasActivas, perspectiva],
  );

  const nodoCentral = useMemo(() => obtenerNodoCentral(grafoFiltrado, perspectiva, neuronaId), [grafoFiltrado, perspectiva, neuronaId]);

  const alternarCapa = useCallback((capaId: string) => {
    setCapasActivas((prev) => {
      const nueva = new Set(prev);
      if (nueva.has(capaId)) {
        nueva.delete(capaId);
      } else {
        nueva.add(capaId);
      }
      return nueva;
    });
  }, []);

  const alternarTodasCapas = useCallback((activar: boolean) => {
    if (activar) {
      setCapasActivas(new Set(datos.capas.map((c) => c.id)));
    } else {
      setCapasActivas(new Set());
    }
  }, [datos.capas]);

  const iniciarVuelo = useCallback(() => {
    if (nodoCentral) {
      setModoVuelo(true);
      setTimeout(() => setModoVuelo(false), 3000);
    }
  }, [nodoCentral]);

  const abrirDetalle = useCallback((nodo: Nodo) => {
    setNodoSeleccionado(nodo);
    setPanelDetalleAbierto(true);
  }, []);

  const cerrarDetalle = useCallback(() => {
    setNodoSeleccionado(null);
    setPanelDetalleAbierto(false);
  }, []);

  if (webgl === null) {
    return (
      <div className={cn("h-full w-full flex items-center justify-center", className)} role="status">
        <p className="text-sm text-muted-foreground">{COMPROBANDO}</p>
      </div>
    );
  }

  if (!webgl) {
    return (
      <div className={cn("h-full w-full flex items-center justify-center p-6", className)} role="alert">
        <div className="text-center max-w-md">
          <p className="text-sm text-muted-foreground">{SIN_WEBGL}</p>
          <p className="mt-2 text-xs text-muted-foreground/70">
            Mientras tanto, puedes explorar los datos en la vista de lista accesible.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={contenedorRef}
      className={cn("relative h-full w-full flex flex-col overflow-hidden", className)}
      role="region"
      aria-label="Multiverso 5D — universo vivo de StarSeed"
    >
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3 border-b bg-background/50 backdrop-blur-sm">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Compass className="h-5 w-5 text-primary" aria-hidden="true" />
            <div>
              <h1 className="text-lg font-semibold text-foreground">Multiverso 5D</h1>
              <p className="text-xs text-muted-foreground">
                Universo vivo de StarSeed: 5 dimensiones (X, Y, Z, Tiempo, Capa/Perspectiva)
              </p>
            </div>
          </div>
          <SelectorPerspectiva valor={perspectiva} alCambiar={setPerspectiva} neuronaId={neuronaId} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={iniciarVuelo}
            disabled={!nodoCentral || modoVuelo}
            className={cn(
              "inline-flex items-center gap-1 px-3 py-1.5 text-sm font-medium rounded-lg transition-all",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              modoVuelo || !nodoCentral
                ? "bg-muted text-muted-foreground cursor-not-allowed"
                : "bg-primary text-primary-foreground hover:bg-primary/90",
            )}
            aria-label={modoVuelo ? "Vuelo en curso…" : "Entrar con un vuelo corto desde tu estrella"}
          >
            <Target className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{modoVuelo ? "Volando…" : "Entrar volando"}</span>
          </button>

          <div className="flex items-center gap-1 border-l pl-2 ml-2" aria-hidden="true">
            <Clock className="h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="range"
              min="0"
              max="3"
              step="0.1"
              value={velocidadTiempo}
              onChange={(e) => setVelocidadTiempo(Number(e.target.value))}
              aria-label="Velocidad del tiempo"
              className="w-24 h-1.5 appearance-none bg-muted rounded-full accent-primary"
            />
            <span className="text-xs text-muted-foreground w-10 text-right">{velocidadTiempo.toFixed(1)}×</span>
          </div>

          <button
            type="button"
            onClick={() => setTiempoActual(datos.ahora)}
            className="p-2 rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
            aria-label="Volver al ahora"
            title="Volver al ahora"
          >
            <Clock className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      <div className="flex-1 relative overflow-hidden">
        <Canvas3D
          grafo={grafoFiltrado}
          nodoCentral={nodoCentral}
          reducido={reducido}
          velocidadTiempo={velocidadTiempo}
          tiempoActual={tiempoActual}
          alSeleccionarNodo={abrirDetalle}
          modoVuelo={modoVuelo}
        />

        <aside className="absolute right-3 top-16 bottom-16 z-10 flex flex-col gap-2" aria-label="Capas y filtros">
          <details className="group bg-background/80 backdrop-blur-sm border rounded-xl p-2 min-w-[180px]">
            <summary className="flex items-center gap-2 px-2 py-1.5 text-sm font-medium cursor-pointer list-none">
              <Layers className="h-4 w-4" aria-hidden="true" />
              <span>Capas ({capasActivas.size}/{datos.capas.length})</span>
            </summary>
            <div className="max-h-64 overflow-y-auto p-2 space-y-1">
              {datos.capas.map((capa) => (
                <label key={capa.id} className="flex items-center gap-2 px-2 py-1.5 text-xs rounded-lg hover:bg-accent cursor-pointer">
                  <input
                    type="checkbox"
                    checked={capasActivas.has(capa.id)}
                    onChange={() => alternarCapa(capa.id)}
                    className="h-3.5 w-3.5 accent-primary rounded border-input"
                  />
                  <span
                    className="w-2 h-2 rounded-full flex-shrink-0"
                    style={{ backgroundColor: capa.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{capa.titulo}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{capa.sistemas.join(", ")}</span>
                </label>
              ))}
              <div className="border-t my-1" />
              <button
                type="button"
                onClick={() => alternarTodasCapas(true)}
                className="w-full text-left px-2 py-1.5 text-xs text-primary hover:bg-accent rounded-lg"
              >
                Activar todas
              </button>
              <button
                type="button"
                onClick={() => alternarTodasCapas(false)}
                className="w-full text-left px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent rounded-lg"
              >
                Desactivar todas
              </button>
            </div>
          </details>

          <details className="group bg-background/80 backdrop-blur-sm border rounded-xl p-2 min-w-[180px]">
            <summary className="flex items-center gap-2 px-2 py-1.5 text-sm font-medium cursor-pointer list-none">
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              <span>Sistemas ({datos.sistemas.length})</span>
            </summary>
            <div className="max-h-48 overflow-y-auto p-2 space-y-1">
              {datos.sistemas.map((sistema) => (
                <span key={sistema} className="block px-2 py-1 text-xs text-muted-foreground capitalize">
                  {sistema.replace(/-/g, " ")}
                </span>
              ))}
            </div>
          </details>
        </aside>

        {modoVuelo && (
          <div
            className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
            aria-hidden="true"
            role="status"
            aria-live="polite"
          >
            <div className="bg-background/90 backdrop-blur-md border rounded-xl px-6 py-4 text-center shadow-xl">
              <p className="text-sm font-medium">Vuelo hacia tu estrella…</p>
              <p className="text-xs text-muted-foreground mt-1">
                Centrando la vista en {nodoCentral?.titulo ?? "tu posición"}
              </p>
            </div>
          </div>
        )}
      </div>

      {panelDetalleAbierto && nodoSeleccionado && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="detalle-titulo"
        >
          <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" onClick={cerrarDetalle} aria-hidden="true" />
          <div className="relative w-full sm:max-w-md lg:max-w-lg bg-background border rounded-xl shadow-xl overflow-hidden animate-in slide-in-from-bottom-4 duration-200">
            <header className="flex items-center justify-between p-3 border-b">
              <h2 id="detalle-titulo" className="text-sm font-semibold truncate">{nodoSeleccionado.titulo}</h2>
              <button
                type="button"
                onClick={cerrarDetalle}
                className="p-1 rounded-lg text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
                aria-label="Cerrar detalle"
              >
                <Eye className="h-4 w-4" aria-hidden="true" />
              </button>
            </header>
            <div className="p-3 space-y-3 max-h-[60vh] overflow-y-auto">
              <dl className="space-y-2 text-xs">
                <div className="grid grid-cols-2 gap-1">
                  <dt className="text-muted-foreground">Tipo</dt>
                  <dd className="font-medium capitalize">{nodoSeleccionado.tipo.replace(/-/g, " ")}</dd>
                  <dt className="text-muted-foreground">Formato</dt>
                  <dd className="font-medium">{nodoSeleccionado.formato}</dd>
                  <dt className="text-muted-foreground">Alcance</dt>
                  <dd className="font-medium capitalize">{nodoSeleccionado.alcance}</dd>
                  <dt className="text-muted-foreground">Dueño</dt>
                  <dd className="font-medium">{nodoSeleccionado.dueno}</dd>
                  <dt className="text-muted-foreground">Peso</dt>
                  <dd className="font-medium">{nodoSeleccionado.peso.toFixed(2)}</dd>
                  <dt className="text-muted-foreground">Capas</dt>
                  <dd className="font-medium">{nodoSeleccionado.capas.join(", ")}</dd>
                </div>
                {nodoSeleccionado.tema && (
                  <div className="grid grid-cols-2 gap-1">
                    <dt className="text-muted-foreground">Tema</dt>
                    <dd className="font-medium">{nodoSeleccionado.tema}</dd>
                  </div>
                )}
                {nodoSeleccionado.categoria && (
                  <div className="grid grid-cols-2 gap-1">
                    <dt className="text-muted-foreground">Categoría</dt>
                    <dd className="font-medium">{nodoSeleccionado.categoria}</dd>
                  </div>
                )}
                {nodoSeleccionado.etiquetas.length > 0 && (
                  <div>
                    <dt className="text-muted-foreground">Etiquetas</dt>
                    <dd className="flex flex-wrap gap-1 mt-1">
                      {nodoSeleccionado.etiquetas.map((et) => (
                        <span key={et} className="px-1.5 py-0.5 text-[10px] bg-accent rounded-full">
                          {et}
                        </span>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>
              <div className="flex gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => {
                    window.open(nodoSeleccionado.ref, "_blank");
                    cerrarDetalle();
                  }}
                  className="flex-1 py-2 px-3 text-sm font-medium bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors cursor-pointer"
                >
                  Abrir en su app
                </button>
                <button
                  type="button"
                  onClick={cerrarDetalle}
                  className="flex-1 py-2 px-3 text-sm font-medium border rounded-lg hover:bg-accent transition-colors cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <footer className="flex flex-wrap items-center justify-between gap-2 p-3 border-t bg-background/50 backdrop-blur-sm text-xs text-muted-foreground">
        <div className="flex items-center gap-3 flex-wrap">
          <span className="flex items-center gap-1">
            <Info className="h-3 w-3" aria-hidden="true" />
            Nodos visibles: {grafoFiltrado.nodos.size} | Aristas: {grafoFiltrado.aristas.length}
          </span>
          <span className="flex items-center gap-1">
            Perspectiva: <strong>{perspectiva}</strong>
          </span>
          <span className="flex items-center gap-1">
            Tiempo: <strong>{velocidadTiempo.toFixed(1)}×</strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <kbd className="px-1.5 py-0.5 bg-muted rounded text-[10px] font-mono">?</kbd>
          <span>Ayuda: rueda=zoom, arrastra=rotar, click=nodo, Espacio=centrar</span>
        </div>
      </footer>
    </div>
  );
}

import { PERSPECTIVAS_DISPONIBLES, alcanceParaPerspectiva } from "./perspectiva";

export default Multiverso5D;