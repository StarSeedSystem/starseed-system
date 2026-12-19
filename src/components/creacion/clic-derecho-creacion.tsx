"use client";

/** Clic derecho del Centro de Creación (contrato §4.3): sobre cualquier elemento, «Editar» si es tuyo y, si no,
 * «Crear versión alternativa» privada o pública. Se registra en el MISMO menú que Traducir y Variaciones
 * (`registrarEntradaMenuTexto`); la propiedad la decide `verificarPropiedad` (puro). */

import { useEffect, useRef } from "react";
import type { EntradaMenuTexto } from "@/components/traduccion/menu-texto";
import { registrarEntradaMenuTexto } from "@/components/traduccion/menu-texto";
import { abrirVariaciones } from "@/components/variaciones/variaciones-bus";
import { abrirHerramientaCreacion } from "@/lib/creacion/ventanas";
import { verificarPropiedad, type ResultadoPropiedad } from "@/lib/creacion/propiedad";
import { createClient } from "@/utils/supabase/client";

/** Acciones inyectables (las pruebas pasan las suyas). */
export interface AccionesClicCreacion {
  cuentaId: () => string | null;
  editar: (p: ResultadoPropiedad) => void;
  alternativa: (clave: string, publica: boolean) => void;
}

/** Las tres entradas: «Editar» (tuyo) o «Crear versión alternativa» privada/pública (no tuyo y con clave). Pura. */
export function entradasCreacion(a: AccionesClicCreacion): EntradaMenuTexto[] {
  const prop = (objetivo: Element | null) => verificarPropiedad({ elemento: objetivo, cuentaId: a.cuentaId() });
  const alt = (publica: boolean) => (ctx: { objetivo: Element | null }) => {
    const clave = prop(ctx.objetivo).claveVariacion;
    if (clave) a.alternativa(clave, publica);
  };
  const sinDueno = (ctx: { objetivo: Element | null }) => {
    const p = prop(ctx.objetivo);
    return !p.puedeEditar && p.claveVariacion !== null;
  };
  return [
    {
      id: "creacion-editar",
      etiqueta: "Editar",
      visible: (c) => prop(c.objetivo).puedeEditar,
      ejecutar: (c) => a.editar(prop(c.objetivo)),
    },
    { id: "creacion-alternativa-privada", etiqueta: "Crear versión alternativa (privada)", visible: sinDueno, ejecutar: alt(false) },
    { id: "creacion-alternativa-publica", etiqueta: "Crear versión alternativa (pública)", visible: sinDueno, ejecutar: alt(true) },
  ];
}

export function ClicDerechoCreacion() {
  const cuenta = useRef<string | null>(null);

  useEffect(() => {
    let vivo = true;
    createClient().auth.getUser()
      .then(({ data }) => { if (vivo) cuenta.current = data?.user?.id ?? null; })
      .catch(() => { if (vivo) cuenta.current = null; });
    const quitar = entradasCreacion({
      cuentaId: () => cuenta.current,
      editar: (p) => window.dispatchEvent(abrirHerramientaCreacion("editor", {
        ventana: true,
        datos: { entidad: p.entidad ?? null, clave: p.claveVariacion ?? null },
      })),
      alternativa: (clave, publica) => abrirVariaciones(clave, publica ? { publicar: true } : {}),
    }).map(registrarEntradaMenuTexto);
    return () => { vivo = false; quitar.forEach((q) => q()); };
  }, []);

  return null;
}

export default ClicDerechoCreacion;
