"use client";

/**
 * Editor de funciones rápidas del dock (DCK1217Dc). Es la sección «Funciones rápidas» de la
 * ventana «Personalizar dock»: qué se ve, en qué zona, en qué orden y con qué icono.
 * No guarda nada: devuelve la configuración nueva con `onCambiar`.
 */

import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, GripVertical, RotateCcw, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DOCK_ICON_MAP, DOCK_FALLBACK_ICON, type DockIconKey } from "../dock-config";
import {
  CATALOGO_FUNCIONES_BASICAS, CONFIG_DEFAULTS, iconoParaDock, moverFuncion,
  setIconoPersonalizado, toggleVisible,
  type AccionBasica, type ConfigFuncionBasica, type ZonaDock,
} from "@/lib/dock/funciones-basicas";

const ZONAS: ReadonlyArray<{ id: ZonaDock; etiqueta: string }> = [
  { id: "izquierda", etiqueta: "Izquierda" },
  { id: "centro", etiqueta: "Centro" },
  { id: "derecha", etiqueta: "Derecha" },
];

/** Iconos que el dock sabe pintar (claves de DOCK_ICON_MAP), con nombre legible. */
const ICONOS: ReadonlyArray<[DockIconKey, string]> = [
  ["ArrowLeft", "Flecha atrás"], ["ArrowRight", "Flecha adelante"], ["Undo2", "Deshacer"],
  ["Redo2", "Rehacer"], ["ClipboardList", "Portapapeles"], ["SlidersHorizontal", "Ajustes finos"],
  ["MousePointer", "Puntero"], ["MousePointerClick", "Clic"], ["Camera", "Cámara"],
  ["Search", "Lupa"], ["FileText", "Documento"], ["Compass", "Brújula"],
  ["Sparkles", "Destellos"], ["Zap", "Rayo"],
];

const BOTON = "grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg outline-none transition-colors duration-200 hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-sky-300/70 motion-reduce:transition-none disabled:cursor-not-allowed disabled:opacity-30";
const SELECTOR = "h-11 min-w-32 flex-1 cursor-pointer rounded-lg border border-foreground/15 bg-background px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-sky-300/70";

export function EditorFuncionesRapidas({ funciones, onCambiar }: {
  funciones: ConfigFuncionBasica[];
  onCambiar: (next: ConfigFuncionBasica[]) => void;
}) {
  const [arrastrada, setArrastrada] = useState<AccionBasica | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const enZona = (zona: ZonaDock) => funciones.filter((f) => f.zona === zona).sort((a, b) => a.orden - b.orden);
  /** Suelta la fila arrastrada en el sitio de `destino` (y en su zona). */
  const soltar = (destino: ConfigFuncionBasica) => {
    const sitio = enZona(destino.zona).findIndex((f) => f.id === destino.id);
    if (arrastrada && arrastrada !== destino.id) onCambiar(moverFuncion(funciones, arrastrada, destino.zona, sitio));
    setArrastrada(null);
  };

  return (
    <div className="mb-3 rounded-2xl border border-foreground/10 bg-foreground/[0.02] p-2.5" data-editor-funciones="">
      <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-foreground/80">Funciones rápidas</span>
      <p className="mb-2 text-xs text-muted-foreground">
        Izquierda y Centro van antes de las apps; Derecha, después. Arrastra una fila o usa las flechas.
      </p>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {ZONAS.flatMap((z) => enZona(z.id)).map((fn) => {
          const cat = CATALOGO_FUNCIONES_BASICAS.find((c) => c.id === fn.id);
          if (!cat) return null;
          const Icon = DOCK_ICON_MAP[iconoParaDock(fn, Object.keys(DOCK_ICON_MAP)) as DockIconKey] ?? DOCK_FALLBACK_ICON;
          const vecinas = enZona(fn.zona);
          const pos = vecinas.findIndex((f) => f.id === fn.id);
          return (
            <div
              key={fn.id}
              data-fila-funcion={fn.id}
              draggable
              onDragStart={() => setArrastrada(fn.id)}
              onDragEnd={() => setArrastrada(null)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); soltar(fn); }}
              className={cn("min-w-0 rounded-xl border p-1.5 text-xs", fn.visible ? "border-foreground/20 bg-foreground/[0.04]" : "border-dashed border-foreground/15", arrastrada === fn.id && "opacity-50")}
            >
              <div className="flex items-center gap-2">
                <GripVertical className="size-4 shrink-0 cursor-grab text-muted-foreground" aria-hidden />
                <Icon className="size-5 shrink-0" />
                <span className="min-w-0 flex-1 break-words font-medium">{cat.etiqueta}</span>
                <button type="button" className={BOTON} onClick={() => onCambiar(toggleVisible(funciones, fn.id))} aria-pressed={fn.visible} aria-label={`${fn.visible ? "Ocultar" : "Mostrar"} ${cat.etiqueta}`} title={fn.visible ? "Se ve en el dock" : "Oculta"}>
                  {fn.visible ? <Check className="size-4 text-emerald-400" /> : <X className="size-4 text-muted-foreground" />}
                </button>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <select className={SELECTOR} aria-label={`Zona del dock para ${cat.etiqueta}`} value={fn.zona} onChange={(e) => onCambiar(moverFuncion(funciones, fn.id, e.target.value as ZonaDock, funciones.length))}>
                  {ZONAS.map((z) => <option key={z.id} value={z.id}>{z.etiqueta}</option>)}
                </select>
                <select className={SELECTOR} aria-label={`Icono de ${cat.etiqueta}`} value={fn.iconoPersonalizado ?? ""} onChange={(e) => onCambiar(setIconoPersonalizado(funciones, fn.id, e.target.value || undefined))}>
                  <option value="">Icono de fábrica</option>
                  {ICONOS.map(([clave, nombre]) => <option key={clave} value={clave}>{nombre}</option>)}
                </select>
                <div className="ml-auto flex">
                  <button type="button" className={BOTON} disabled={pos <= 0} onClick={() => onCambiar(moverFuncion(funciones, fn.id, fn.zona, pos - 1))} aria-label={`Mover ${cat.etiqueta} antes`} title="Mover antes">
                    <ArrowLeft className="size-4" />
                  </button>
                  <button type="button" className={BOTON} disabled={pos >= vecinas.length - 1} onClick={() => onCambiar(moverFuncion(funciones, fn.id, fn.zona, pos + 1))} aria-label={`Mover ${cat.etiqueta} después`} title="Mover después">
                    <ArrowRight className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => { if (confirmando) onCambiar(CONFIG_DEFAULTS.map((f) => ({ ...f }))); setConfirmando(!confirmando); }}
        onBlur={() => setConfirmando(false)}
        className="mt-2 flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full border border-foreground/15 px-3 text-xs outline-none hover:bg-foreground/5 focus-visible:ring-2 focus-visible:ring-sky-300/70"
      >
        <RotateCcw className="size-3.5 shrink-0" aria-hidden />
        {confirmando ? "Confirmar restauración" : "Restaurar funciones por defecto"}
      </button>
    </div>
  );
}
