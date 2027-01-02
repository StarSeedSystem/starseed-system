"use client";

/**
 * Cuenta › Personalización › Temas (PRB0102). Los estilos completos, «Mis temas» y los colores que puso un diseño.
 * Antes solo se montaban en un editor que ninguna página abría: después de la bienvenida no había forma de llegar.
 */
import { useCallback, useEffect, useState } from "react";
import { Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { appliedTheme, listThemes, quitarTemaAplicado } from "@/lib/design/theme-engine";
import { ElegirEstilo } from "./elegir-estilo";
import { MisTemas } from "./mis-temas";

function ColoresPuestos() {
  const [nombre, setNombre] = useState<string | null>(null);
  const leer = useCallback(() => {
    const id = appliedTheme()?.id;
    setNombre(id ? listThemes().find((t) => t.id === id)?.name ?? id : null);
  }, []);
  useEffect(() => {
    leer();
    window.addEventListener("starseed:theme-applied", leer);
    return () => window.removeEventListener("starseed:theme-applied", leer);
  }, [leer]);
  if (!nombre) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-muted/40 p-3 text-[13px]">
      <Palette className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 break-words">Colores puestos: {nombre}</span>
      <Button type="button" size="sm" variant="outline" className="min-h-11 cursor-pointer" onClick={() => { quitarTemaAplicado(); leer(); }}>Quitar</Button>
    </div>
  );
}

export function SeccionTemas() {
  return (
    <div id="temas" className="scroll-mt-6 space-y-5">
      <div>
        <h3 className="mb-1 text-sm font-semibold text-foreground">Estilo completo</h3>
        <p className="mb-3 text-[13px] text-muted-foreground">Cambia de una vez el fondo, los elementos, los iconos, el cursor y los widgets de tu Inicio.</p>
        <ElegirEstilo />
      </div>
      <ColoresPuestos />
      <MisTemas />
    </div>
  );
}
