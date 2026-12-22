"use client";

/**
 * Sección de tareas en la caja del control directo: lista corta (activa resaltada, en cola,
 * últimas hechas) con botones Activar, Descartar, Terminar; se suscribe al almacén.
 * Enlace «Notas de esta app» que muestra las notas (solo lectura, con borrar).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/PopoverView.swift` (tarea en curso con pasos y Stop),
 * `app/Sources/FreefallCore/CommandBox.swift` (task add/activate/done/dismiss).
 */

import { useEffect, useState } from "react";
import { Trash2, CheckCircle, Circle, FileText, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  agregarTarea,
  activarTarea,
  descartarTarea,
  terminarTarea,
  suscribir,
  obtenerSnapshot,
  type Tarea,
} from "@/lib/control-directo/tareas";
import { limpiarNota, ALMACEN } from "@/lib/control-directo/notas-app";

const BOTON = "inline-flex min-h-[32px] min-w-[32px] items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-45";

function usarTareas() {
  const [snapshot, setSnapshot] = useState(() => obtenerSnapshot());

  useEffect(() => {
    const desuscribir = suscribir(() => {
      setSnapshot(obtenerSnapshot());
    });
    return desuscribir;
  }, []);

  return snapshot;
}

function TareaFila({ tarea, esActiva }: { tarea: Tarea; esActiva: boolean }) {
  const [mostrarConfirmarDescartar, setMostrarConfirmarDescartar] = useState(false);

  const handleActivar = () => {
    if (!esActiva) activarTarea(tarea.id);
  };

  const handleDescartar = () => {
    if (esActiva) {
      setMostrarConfirmarDescartar(true);
    } else {
      descartarTarea(tarea.id);
    }
  };

  const handleTerminar = () => {
    if (esActiva) terminarTarea(tarea.id);
  };

  const handleConfirmarDescartar = (confirmar: boolean) => {
    setMostrarConfirmarDescartar(false);
    if (confirmar) descartarTarea(tarea.id);
  };

  if (mostrarConfirmarDescartar) {
    return (
      <div className="flex items-center gap-1.5 rounded-lg border border-amber-300/50 bg-amber-500/15 p-2">
        <p className="flex-1 text-[11px] text-amber-50">¿Descartar la tarea activa?</p>
        <button onClick={() => handleConfirmarDescartar(true)} className={cn(BOTON, "bg-emerald-500/85 text-zinc-950 hover:bg-emerald-400")}>
          <CheckCircle className="h-3.5 w-3.5" /> Sí
        </button>
        <button onClick={() => handleConfirmarDescartar(false)} className={cn(BOTON, "border border-white/20 text-white hover:bg-white/10")}>
          <X className="h-3.5 w-3.5" /> No
        </button>
      </div>
    );
  }

  return (
    <li
      className={cn(
        "flex items-center gap-2 rounded-lg border px-2 py-1.5 transition",
        esActiva
          ? "border-cyan-300/50 bg-cyan-500/15"
          : tarea.estado === "hecha"
          ? "border-emerald-300/30 bg-emerald-500/10"
          : "border-white/10 bg-white/[0.03]"
      )}
      aria-current={esActiva ? "true" : undefined}
    >
      <span
        className={cn(
          "shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center",
          esActiva
            ? "border-cyan-400 bg-cyan-500/30"
            : tarea.estado === "hecha"
            ? "border-emerald-400 bg-emerald-500/30"
            : "border-white/20"
        )}
        aria-hidden="true"
      >
        {esActiva && <span className="w-2 h-2 rounded-full bg-cyan-400" />}
        {tarea.estado === "hecha" && <CheckCircle className="h-3 w-3 text-emerald-400" />}
      </span>
      <span className={cn("min-w-0 flex-1 break-words text-[12px]", esActiva ? "font-semibold text-white" : "text-white/80")}>
        {tarea.texto}
      </span>
      <div className="flex items-center gap-1 shrink-0">
        {!esActiva && tarea.estado === "cola" && (
          <button
            onClick={handleActivar}
            aria-label={`Activar: ${tarea.texto}`}
            title="Activar esta tarea"
            className={cn(BOTON, "border border-cyan-400/50 text-cyan-400 hover:bg-cyan-500/10")}
          >
            <Circle className="h-3.5 w-3.5" />
          </button>
        )}
        {esActiva && (
          <button
            onClick={handleTerminar}
            aria-label={`Terminar: ${tarea.texto}`}
            title="Marcar como hecha"
            className={cn(BOTON, "border border-emerald-400/50 text-emerald-400 hover:bg-emerald-500/10")}
          >
            <CheckCircle className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          onClick={handleDescartar}
          aria-label={`Descartar: ${tarea.texto}`}
          title="Descartar"
          className={cn(BOTON, "border border-rose-400/50 text-rose-400 hover:bg-rose-500/10")}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </li>
  );
}

function SeccionTareas({ titulo, tareas, esActiva }: { titulo: string; tareas: Tarea[]; esActiva?: boolean }) {
  if (tareas.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <h4 className="text-[10px] font-semibold uppercase tracking-wide text-white/50">{titulo}</h4>
      <ol aria-label={titulo} className="space-y-1" role="list">
        {tareas.map((t) => (
          <TareaFila key={t.id} tarea={t} esActiva={!!esActiva && t.estado === "activa"} />
        ))}
      </ol>
    </div>
  );
}

function NotasApp({ appNombre }: { appNombre: string }) {
  const [notas, setNotas] = useState<string[]>([]);
  const [mostrando, setMostrando] = useState(false);

  const refrescar = () => {
    const datos = ALMACEN.get(appNombre) ?? [];
    setNotas([...datos].reverse());
  };

  const handleBorrar = (idx: number) => {
    const actuales = ALMACEN.get(appNombre) ?? [];
    const invertido = [...actuales].reverse();
    invertido.splice(idx, 1);
    ALMACEN.set(appNombre, invertido.reverse());
    setNotas(invertido);
  };

  const toggle = () => {
    setMostrando((m) => !m);
    if (!mostrando) refrescar();
  };

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={toggle}
        className="flex items-center gap-1.5 text-[12px] text-sky-400 hover:text-sky-300"
        aria-expanded={mostrando}
        aria-controls="notas-app-panel"
      >
        <FileText className="h-3.5 w-3.5" />
        <span>Notas de esta app</span>
        {mostrando ? "▲" : "▼"}
      </button>
      {mostrando && (
        <div id="notas-app-panel" className="space-y-1 ml-5.5" role="region" aria-label="Notas de la app">
          {notas.length === 0 ? (
            <p className="text-[11px] text-white/50">Sin notas guardadas.</p>
          ) : (
            notas.map((nota, idx) => (
              <div key={idx} className="flex items-start gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5">
                <span className="min-w-0 flex-1 break-words text-[11px] text-white/80">{limpiarNota(nota)}</span>
                <button
                  onClick={() => handleBorrar(idx)}
                  aria-label={`Borrar nota ${idx + 1}`}
                  className="shrink-0 text-white/40 hover:text-rose-400"
                  title="Borrar"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export interface TareasCajaProps {
  /** Nombre de la app/sección actual para las notas. */
  appNombre?: string;
}

export function TareasCaja({ appNombre = "StarSeed OS › Documentos" }: TareasCajaProps) {
  const { activa, cola, hechas } = usarTareas();

  const hayTareas = activa || cola.length > 0 || hechas.length > 0;

  if (!hayTareas) return null;

  return (
    <section className="space-y-3 pt-2" aria-labelledby="tareas-titulo">
      <h3 id="tareas-titulo" className="text-[10.5px] font-semibold uppercase tracking-wide text-white/50">
        Tareas
      </h3>

      <SeccionTareas titulo="En curso" tareas={activa ? [activa] : []} esActiva={true} />
      <SeccionTareas titulo="En cola" tareas={cola} />
      <SeccionTareas titulo="Hechas" tareas={hechas.slice(0, 5)} />

      <NotasApp appNombre={appNombre} />
    </section>
  );
}