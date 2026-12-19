"use client";

/**
 * EditorFuncionesRapidas — editor visual de las funciones básicas del dock (Ola 1217b).
 * ─────────────────────────────────────────────────────────────────────────────
 * Permite elegir del catálogo qué funciones se ven, en qué zona (izquierda/centro/derecha),
 * su orden (arrastrar), su icono y su acción; y restaurar valores por defecto.
 * Diseño StarSeed (Trinity Liquid Crystal), claro y centrado.
 */

import { useCallback, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RefreshCw, Check, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  CONFIG_DEFAULTS,
  loadFuncionesBasicas,
  saveFuncionesBasicas,
  resetFuncionesBasicas,
  type ConfigFuncionBasica,
  type AccionBasica,
  type ZonaDock,
} from "@/lib/dock/funciones-basicas";
import { ZonaDropTarget } from "./editor-funciones-rapidas/zona-drop-target";
import { SelectorIcono } from "./editor-funciones-rapidas/selector-icono";
import { SelectorZona } from "./editor-funciones-rapidas/selector-zona";

const ZONAS: ZonaDock[] = ["izquierda", "centro", "derecha"];

export interface EditorFuncionesRapidasProps {
  abierto: boolean;
  alCerrar: () => void;
}

export function EditorFuncionesRapidas({ abierto, alCerrar }: EditorFuncionesRapidasProps) {
  const [config, setConfig] = useState<ConfigFuncionBasica[]>(() => loadFuncionesBasicas());
  const [selectorIcono, setSelectorIcono] = useState<{ itemId: AccionBasica; iconoActual: string } | null>(null);
  const [selectorZona, setSelectorZona] = useState<{ itemId: AccionBasica; zonaActual: ZonaDock } | null>(null);
  const [itemArrastrado, setItemArrastrado] = useState<AccionBasica | null>(null);

  const handleToggle = useCallback((id: AccionBasica) => {
    setConfig((c) => { 
      const idx = c.findIndex((x) => x.id === id);
      if (idx < 0) return c;
      const nuevo = [...c];
      nuevo[idx] = { ...nuevo[idx], visible: !nuevo[idx].visible };
      return nuevo;
    });
  }, []);

  const handleMover = useCallback((id: AccionBasica, zona: ZonaDock, orden: number) => {
    setConfig((c) => {
      const idx = c.findIndex((x) => x.id === id);
      if (idx < 0) return c;
      const actual = c[idx];
      if (actual.zona === zona && actual.orden === orden) return c;
      const nuevo = [...c];
      nuevo[idx] = { ...actual, zona, orden };
      return nuevo;
    });
  }, []);

  const handleIconoChange = useCallback((id: AccionBasica, icono: string) => {
    setConfig((c) => c.map((x) => x.id === id ? { ...x, iconoPersonalizado: icono } : x));
  }, []);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }, []);

  const handleDrop = useCallback((e: React.DragEvent, zonaDestino: ZonaDock) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("application/x-funcion-basica") as AccionBasica;
    if (!id || !itemArrastrado || id !== itemArrastrado) return;
    const itemsDestino = config.filter((x) => x.zona === zonaDestino && x.visible).sort((a, b) => a.orden - b.orden);
    const orden = itemsDestino.length;
    handleMover(id, zonaDestino, orden);
    setItemArrastrado(null);
  }, [config, handleMover, itemArrastrado]);

  const handleDragEnd = useCallback(() => {
    setItemArrastrado(null);
  }, []);

  const abrirSelectorIcono = useCallback((id: AccionBasica, iconoActual: string) => {
    setSelectorIcono({ itemId: id, iconoActual });
  }, []);

  const abrirSelectorZona = useCallback((id: AccionBasica, zonaActual: ZonaDock) => {
    setSelectorZona({ itemId: id, zonaActual });
  }, []);

  const restaurarDefaults = useCallback(() => {
    resetFuncionesBasicas();
    setConfig(CONFIG_DEFAULTS.map((c) => ({ ...c })));
  }, []);

  const guardarYCerrar = useCallback(() => {
    saveFuncionesBasicas(config);
    alCerrar();
  }, [config, alCerrar]);

  if (typeof document === "undefined") return null;

  return (
    <Dialog open={abierto} onOpenChange={(a) => { if (!a) alCerrar(); }}>
      <DialogContent className="max-h-[92dvh] max-w-4xl p-4 sm:p-6" aria-describedby="editor-funciones-descripcion">
        <div className="space-y-4" data-editor-funciones-rapidas>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 pr-10">
              <Settings className="size-5 text-cyan-300" aria-hidden /> Editor de funciones rápidas
            </DialogTitle>
            <DialogDescription id="editor-funciones-descripcion">
              Elige qué funciones se ven en el dock, su zona, orden e icono. Arrastra para reordenar.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 lg:grid-cols-3">
            {ZONAS.map((zona) => (
              <ZonaDropTarget
                key={zona}
                zona={zona}
                config={config}
                itemArrastrado={itemArrastrado}
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragEnd={handleDragEnd}
                alToggle={handleToggle}
                alAbrirSelectorIcono={abrirSelectorIcono}
                alAbrirSelectorZona={abrirSelectorZona}
              />
            ))}
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-white/10 pt-3 sm:flex-row sm:justify-between">
            <Button type="button" variant="outline" onClick={restaurarDefaults} className="cursor-pointer">
              <RefreshCw className="size-4 mr-2" aria-hidden /> Restaurar por defecto
            </Button>
            <Button type="button" onClick={guardarYCerrar} className="cursor-pointer">
              <Check className="size-4 mr-2" aria-hidden /> Guardar y cerrar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}