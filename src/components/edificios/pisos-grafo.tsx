"use client";

/**
 * PisosGrafo — Vista de grafo de los pisos de un edificio (EDI1205B · fase E2).
 * Muestra los pisos como nodos y sus vínculos como aristas, sin jerarquía.
 * Identidad Trinity Liquid Crystal, accesible, modo eco.
 */

import { useMemo, useRef, useEffect, useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Circle,
  Link2,
  ChevronRight,
  Plus,
  Edit2,
  Trash2,
  Eye,
  Lock,
  Unlock,
  Play,
  Settings,
  GitBranch,
  LayoutGrid,
  BarChart2,
  PenTool,
  FileText,
  FolderOpen,
  Check,
  X,
} from "lucide-react";
import type { Edificio, Piso, Vinculo, OrigenDestino, TipoVinculo, PermisoPiso } from "@/lib/edificios/tipos";
import { vecinosDePiso } from "@/lib/edificios/modelo";

interface PisosGrafoProps {
  edificio: Edificio;
  pisoSeleccionadoId: string | null;
  onPisoSeleccionado: (id: string | null) => void;
  onCrearVinculo: (origen: OrigenDestino | null) => void;
  onEliminarVinculo: (vinculoId: string) => void;
  modoEco: boolean;
}

const COLORES_FUNCION: Record<string, string> = {
  contenidos: "from-cyan-500 to-cyan-400",
  nodos: "from-emerald-500 to-emerald-400",
  servidores: "from-amber-500 to-amber-400",
  recursos: "from-fuchsia-500 to-fuchsia-400",
  operaciones: "from-blue-500 to-blue-400",
  desarrollo: "from-violet-500 to-violet-400",
  comunidad: "from-rose-500 to-rose-400",
  libre: "from-white/30 to-white/10",
};

const ICONOS_FUNCION: Record<string, React.ComponentType<{ className?: string }>> = {
  contenidos: FileText,
  nodos: GitBranch,
  servidores: LayoutGrid,
  recursos: BarChart2,
  operaciones: Settings,
  desarrollo: PenTool,
  comunidad: FolderOpen,
  libre: Circle,
};

const COLORES_VINCULO: Record<TipoVinculo, string> = {
  contiene: "border-cyan-500/50",
  sincroniza: "border-emerald-500/50",
  alimenta: "border-amber-500/50",
  ejecuta: "border-fuchsia-500/50",
  refleja: "border-rose-500/50",
};

const ETIQUETAS_VINCULO: Record<TipoVinculo, string> = {
  contiene: "contiene",
  sincroniza: "sincroniza",
  alimenta: "alimenta",
  ejecuta: "ejecuta",
  refleja: "refleja",
};

function NodoPiso({
  piso,
  esSeleccionado,
  esVecino,
  vecinosCount,
  onClick,
  onEditar,
  onEliminar,
  onVerDetalle,
  modoEco,
}: {
  piso: Piso;
  esSeleccionado: boolean;
  esVecino: boolean;
  vecinosCount: number;
  onClick: () => void;
  onEditar: () => void;
  onEliminar: () => void;
  onVerDetalle: () => void;
  modoEco: boolean;
}) {
  const IconoFuncion = ICONOS_FUNCION[piso.funcion] || Circle;
  const colorFuncion = COLORES_FUNCION[piso.funcion] || COLORES_FUNCION.libre;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onClick();
    }
  };

  return (
    <div
      className={cn(
        "relative flex flex-col items-center gap-2 rounded-xl border-2 p-3 transition-all duration-200 motion-reduce:transition-none",
        "focus:outline-none focus:ring-2 focus:ring-cyan-500/50 focus:ring-offset-2 focus:ring-offset-black",
        "cursor-pointer",
        esSeleccionado
          ? "border-cyan-400 bg-cyan-500/10 shadow-[0_0_12px_rgba(6,182,212,0.3)]"
          : esVecino
          ? "border-emerald-400/50 bg-emerald-500/5"
          : "border-white/10 bg-white/5 hover:border-white/30 hover:bg-white/10"
      )}
      style={{ minWidth: 140, maxWidth: 180 }}
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      aria-pressed={esSeleccionado}
      aria-label={esSeleccionado ? `Piso ${piso.nombre} seleccionado` : `Seleccionar piso ${piso.nombre}`}
    >
      <div
        className={cn(
          "flex h-12 w-12 items-center justify-center rounded-xl transition-colors",
          "bg-gradient-to-br",
          colorFuncion,
          esSeleccionado && "ring-2 ring-cyan-400 ring-offset-2 ring-offset-black"
        )}
        aria-hidden="true"
      >
        <IconoFuncion className="h-6 w-6 text-white" />
      </div>

      <div className="text-center w-full">
        <div className="flex items-center justify-center gap-1.5">
          <span className="truncate font-medium text-white">{piso.nombre}</span>
          {esSeleccionado && (
            <span className="flex h-4 w-4 items-center justify-center rounded-full bg-cyan-500 text-[10px] text-white" aria-hidden="true">
              ✓
            </span>
          )}
        </div>
        <Badge
          variant="outline"
          className={cn(
            "text-[9px] mt-1",
            esSeleccionado ? "border-cyan-400/50 text-cyan-300" : "border-white/10 text-white/50"
          )}
        >
          {piso.funcion}
        </Badge>
        <div className="mt-1 flex items-center justify-center gap-1.5 text-[10px] text-white/40">
          <span className="flex items-center gap-0.5">
            <GitBranch className="h-3 w-3" /> {vecinosCount}
          </span>
          <span className="flex items-center gap-0.5">
            <FolderOpen className="h-3 w-3" /> {piso.carpetas.length}
          </span>
        </div>
      </div>

      {/* Menú de acciones */}
      <div className="absolute right-1 top-1 flex flex-col gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onVerDetalle(); }}
          className="rounded-md p-1 text-white/60 hover:text-white hover:bg-white/10"
          aria-label={`Ver detalle de ${piso.nombre}`}
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onEditar(); }}
          className="rounded-md p-1 text-white/60 hover:text-white hover:bg-white/10"
          aria-label={`Editar ${piso.nombre}`}
        >
          <Edit2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onEliminar(); }}
          className="rounded-md p-1 text-white/60 hover:text-red-400 hover:bg-red-500/10"
          aria-label={`Eliminar ${piso.nombre}`}
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

function AristaVinculo({
  vinculo,
  posicionOrigen,
  posicionDestino,
  onEliminar,
  modoEco,
}: {
  vinculo: Vinculo;
  posicionOrigen: { x: number; y: number };
  posicionDestino: { x: number; y: number };
  onEliminar: () => void;
  modoEco: boolean;
}) {
  const color = COLORES_VINCULO[vinculo.tipo];
  const etiqueta = ETIQUETAS_VINCULO[vinculo.tipo];

  const dx = posicionDestino.x - posicionOrigen.x;
  const dy = posicionDestino.y - posicionOrigen.y;
  const distancia = Math.sqrt(dx * dx + dy * dy);
  const angulo = Math.atan2(dy, dx) * (180 / Math.PI);

  const centroX = (posicionOrigen.x + posicionDestino.x) / 2;
  const centroY = (posicionOrigen.y + posicionDestino.y) / 2;

  if (modoEco) {
    return (
      <div
        className={cn(
          "absolute border-t-2 transition-opacity",
          color,
          "origin-center"
        )}
        style={{
          left: posicionOrigen.x,
          top: posicionOrigen.y,
          width: distancia,
          transform: `rotate(${angulo}deg)`,
          transformOrigin: "0 0",
        }}
        aria-hidden="true"
      />
    );
  }

  return (
    <g className="transition-opacity">
      <line
        x1={posicionOrigen.x}
        y1={posicionOrigen.y}
        x2={posicionDestino.x}
        y2={posicionDestino.y}
        className={cn("stroke-2 transition-colors", color.replace("border", "stroke"))}
        style={{ strokeDasharray: "8,4", strokeLinecap: "round" }}
      />
      {/* Flecha direccional */}
      <polygon
        points={`${distancia - 12},-6 ${distancia},0 ${distancia - 12},6`}
        className={cn("transition-colors", color.replace("border", "fill"))}
        style={{
          transform: `translate(${posicionOrigen.x}px, ${posicionOrigen.y}px) rotate(${angulo}deg)`,
          transformOrigin: "0 0",
        }}
      />
      {/* Etiqueta del vínculo */}
      <text
        x={centroX}
        y={centroY - 8}
        className="text-[10px] font-medium pointer-events-none"
        style={{ fill: "white", textAnchor: "middle" }}
      >
        {etiqueta}
      </text>
      {/* Botón eliminar */}
      <foreignObject
        x={centroX - 12}
        y={centroY + 8}
        width={24}
        height={24}
      >
        <button
          type="button"
          onClick={onEliminar}
          className="rounded-full p-1 text-white/50 hover:text-red-400 hover:bg-red-500/10 transition-colors"
          aria-label={`Eliminar vínculo ${etiqueta}`}
        >
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </foreignObject>
    </g>
  );
}

export default function PisosGrafo({
  edificio,
  pisoSeleccionadoId,
  onPisoSeleccionado,
  onCrearVinculo,
  onEliminarVinculo,
  modoEco,
}: PisosGrafoProps) {
  const contenedorRef = useRef<HTMLDivElement>(null);
  const [posiciones, setPosiciones] = useState<Record<string, { x: number; y: number }>>({});
  const [editandoPisoId, setEditandoPisoId] = useState<string | null>(null);
  const [nombreEditPiso, setNombreEditPiso] = useState("");
  const [creandoVinculoDesde, setCreandoVinculoDesde] = useState<OrigenDestino | null>(null);
  const [tipoVinculo, setTipoVinculo] = useState<TipoVinculo>("contiene");

  // Calcular posiciones iniciales (layout circular simple)
  useEffect(() => {
    if (!contenedorRef.current) return;
    const ancho = contenedorRef.current.clientWidth;
    const alto = contenedorRef.current.clientHeight;
    const centroX = ancho / 2;
    const centroY = alto / 2;
    const radio = Math.min(ancho, alto) * 0.35;

    const nuevasPosiciones: Record<string, { x: number; y: number }> = {};
    edificio.pisos.forEach((piso, i) => {
      const angulo = (i / Math.max(edificio.pisos.length, 1)) * 2 * Math.PI - Math.PI / 2;
      nuevasPosiciones[piso.id] = {
        x: centroX + radio * Math.cos(angulo),
        y: centroY + radio * Math.sin(angulo),
      };
    });
    setPosiciones(nuevasPosiciones);
  }, [edificio.pisos.length, edificio.pisos.map((p) => p.id).join(",")]);

  const vecinosSeleccionado = useMemo(() => {
    if (!pisoSeleccionadoId) return new Set<string>();
    return new Set(vecinosDePiso(edificio, pisoSeleccionadoId).map((p) => p.id));
  }, [edificio, pisoSeleccionadoId]);

  const handleClickPiso = useCallback((piso: Piso) => {
    if (creandoVinculoDesde) {
      if (creandoVinculoDesde.id === piso.id) {
        toast.message("No puedes vincular un piso consigo mismo.");
        return;
      }
      onCrearVinculo({
        tipo: "piso",
        id: piso.id,
      });
      setCreandoVinculoDesde(null);
      return;
    }
    onPisoSeleccionado(piso.id);
  }, [creandoVinculoDesde, onCrearVinculo, onPisoSeleccionado]);

  const handleIniciarVinculo = useCallback((piso: Piso) => {
    setCreandoVinculoDesde({ tipo: "piso", id: piso.id });
    onCrearVinculo({ tipo: "piso", id: piso.id });
  }, [onCrearVinculo]);

  const handleEditarPiso = useCallback((piso: Piso) => {
    setEditandoPisoId(piso.id);
    setNombreEditPiso(piso.nombre);
  }, []);

  const handleGuardarEdicion = useCallback(() => {
    if (editandoPisoId && nombreEditPiso.trim()) {
      // La actualización se hace desde el padre via onActualizarPiso
      // Aquí solo cerramos el editor
      setEditandoPisoId(null);
    }
  }, [editandoPisoId, nombreEditPiso]);

  const handleEliminarPiso = useCallback((pisoId: string) => {
    // La eliminación se hace desde el padre
    onPisoSeleccionado(null);
  }, [onPisoSeleccionado]);

  const handleVerDetalle = useCallback((piso: Piso) => {
    onPisoSeleccionado(piso.id);
  }, [onPisoSeleccionado]);

  if (edificio.pisos.length === 0) {
    return (
      <div className="rounded-xl border border-white/10 bg-white/5 p-8 text-center" role="status">
        <GitBranch className="mx-auto h-16 w-16 text-white/20" />
        <h3 className="mt-4 text-lg font-medium text-white">Sin pisos</h3>
        <p className="mt-2 text-sm text-white/50">
          Crea tu primer piso desde la barra superior. Cada piso es un área especializada
          (contenidos, nodos, servidores, recursos, operaciones, desarrollo, comunidad o libre).
        </p>
      </div>
    );
  }

  return (
    <div
      ref={contenedorRef}
      className="relative rounded-xl border border-white/10 bg-white/5 min-h-[400px] overflow-hidden"
      role="graphics-document"
      aria-label={`Grafo de ${edificio.pisos.length} pisos del edificio ${edificio.nombre}`}
    >
      {/* SVG para las aristas (vínculos) */}
      {!modoEco && (
        <svg
          className="absolute inset-0 pointer-events-none"
          style={{ width: "100%", height: "100%" }}
          aria-hidden="true"
        >
          <defs>
            <marker
              id="arrowhead"
              markerWidth="10"
              markerHeight="7"
              refX="9"
              refY="3.5"
              orient="auto"
            >
              <polygon points="0 0, 10 3.5, 0 7" className="fill-white/30" />
            </marker>
          </defs>
          {edificio.vinculos
            .filter((v) => v.origen.tipo === "piso" && v.destino.tipo === "piso")
            .filter((v) => posiciones[v.origen.id] && posiciones[v.destino.id])
            .map((vinculo) => (
              <AristaVinculo
                key={vinculo.id}
                vinculo={vinculo}
                posicionOrigen={posiciones[vinculo.origen.id]}
                posicionDestino={posiciones[vinculo.destino.id]}
                onEliminar={() => onEliminarVinculo(vinculo.id)}
                modoEco={modoEco}
              />
            ))}
        </svg>
      )}

      {/* Modo eco: líneas CSS simples */}
      {modoEco && (
        <>
          {edificio.vinculos
            .filter((v) => v.origen.tipo === "piso" && v.destino.tipo === "piso")
            .filter((v) => posiciones[v.origen.id] && posiciones[v.destino.id])
            .map((vinculo) => (
              <AristaVinculo
                key={vinculo.id}
                vinculo={vinculo}
                posicionOrigen={posiciones[vinculo.origen.id]}
                posicionDestino={posiciones[vinculo.destino.id]}
                onEliminar={() => onEliminarVinculo(vinculo.id)}
                modoEco={modoEco}
              />
            ))}
        </>
      )}

      {/* Nodos (pisos) */}
      <div className="relative" style={{ width: "100%", height: "100%" }}>
        {edificio.pisos.map((piso) => {
          const pos = posiciones[piso.id];
          if (!pos) return null;
          const esSeleccionado = piso.id === pisoSeleccionadoId;
          const esVecino = vecinosSeleccionado.has(piso.id);
          const vecinosCount = vecinosDePiso(edificio, piso.id).length;

          return (
            <div
              key={piso.id}
              className="absolute"
              style={{
                left: pos.x - 90,
                top: pos.y - 70,
                zIndex: esSeleccionado ? 10 : esVecino ? 5 : 1,
              }}
            >
              {editandoPisoId === piso.id ? (
                <div className="flex flex-col items-center gap-1.5 w-48">
                  <input
                    type="text"
                    value={nombreEditPiso}
                    onChange={(e) => setNombreEditPiso(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleGuardarEdicion()}
                    onBlur={handleGuardarEdicion}
                    className="w-full rounded-md border border-white/15 bg-black/30 px-2 py-1 text-sm text-white text-center"
                    autoFocus
                    aria-label="Nombre del piso"
                  />
                  <div className="flex gap-1">
                    <Button size="sm" className="h-6 gap-1" onClick={handleGuardarEdicion}>
                      <Check className="h-3 w-3" />
                    </Button>
                    <Button size="sm" variant="ghost" className="h-6" onClick={() => setEditandoPisoId(null)}>
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                </div>
              ) : (
                <NodoPiso
                  piso={piso}
                  esSeleccionado={esSeleccionado}
                  esVecino={esVecino}
                  vecinosCount={vecinosCount}
                  onClick={() => handleClickPiso(piso)}
                  onEditar={() => handleEditarPiso(piso)}
                  onEliminar={() => handleEliminarPiso(piso.id)}
                  onVerDetalle={() => handleVerDetalle(piso)}
                  modoEco={modoEco}
                />
              )}
            </div>
          );
        })}
      </div>

      {/* Overlay para crear vínculo */}
      {creandoVinculoDesde && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
          onClick={() => setCreandoVinculoDesde(null)}
          aria-label="Creando vínculo - haz clic en otro piso para conectar, o fuera para cancelar"
        >
          <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/90 p-6 max-w-md w-full mx-4">
            <div className="flex items-center gap-2 mb-4">
              <Link2 className="h-6 w-6 text-cyan-400" />
              <span className="text-lg font-semibold text-cyan-50">Crear vínculo desde «{edificio.pisos.find((p) => p.id === creandoVinculoDesde?.id)?.nombre}»</span>
            </div>
            <p className="text-white/70 mb-4">
              Haz clic en otro piso para conectarlo, o fuera de este cuadro para cancelar.
            </p>
            <div className="mb-4">
              <label className="block text-sm text-white/60 mb-1">Tipo de vínculo</label>
              <select
                value={tipoVinculo}
                onChange={(e) => setTipoVinculo(e.target.value as TipoVinculo)}
                className="w-full rounded-md border border-white/15 bg-black/30 px-3 py-2 text-sm text-white"
              >
                <option value="contiene">Contiene</option>
                <option value="sincroniza">Sincroniza</option>
                <option value="alimenta">Alimenta</option>
                <option value="ejecuta">Ejecuta</option>
                <option value="refleja">Refleja</option>
              </select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setCreandoVinculoDesde(null)}>
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Leyenda */}
      <div className="absolute bottom-3 right-3 rounded-lg border border-white/10 bg-black/70 p-3 text-[11px] text-white/70 pointer-events-none">
        <div className="mb-2 font-medium text-white">Leyenda</div>
        <div className="flex flex-wrap gap-3">
          {Object.entries(COLORES_VINCULO).map(([tipo, color]) => (
            <span key={tipo} className="flex items-center gap-1.5">
              <span className={cn("h-1.5 w-6 rounded", color.replace("border", "bg"))} />
              <span>{ETIQUETAS_VINCULO[tipo as TipoVinculo]}</span>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
