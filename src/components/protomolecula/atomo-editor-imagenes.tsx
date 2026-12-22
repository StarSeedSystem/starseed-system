"use client";

/** Protomolécula · Vista del átomo «Editor de imagen» (IMG1011C): la imagen de su capa con los ajustes en vivo. */
import { useMemo } from "react";
import { almacenNavegador, cargarMolecula } from "@/lib/protomolecula/almacen-moleculas";
import { esUrlDeImagen, estiloDeImagen } from "@/lib/protomolecula/atomos/editor-imagenes";
import type { VistaProps } from "@/lib/protomolecula/registro-atomos";

/** La vista solo recibe el id del átomo: `moleculaDesdeImagen` lo forma como «<molécula>-atomo». */
function imagenDelAtomo(atomoId: string): string | null {
  const almacen = almacenNavegador();
  const m = almacen ? cargarMolecula(almacen, atomoId.replace(/-atomo$/, "")) : null;
  const capa = m?.capas.find((c) => "referencia" in c && c.referencia?.tipo === "imagen");
  const url = capa && "referencia" in capa ? capa.referencia?.id : undefined;
  return url && esUrlDeImagen(url) ? url : null;
}

export default function AtomoEditorImagenes({ atomoId, valores }: VistaProps) {
  const url = useMemo(() => imagenDelAtomo(atomoId), [atomoId]);
  if (!url) {
    return <p role="status" className="p-4 text-sm text-muted-foreground">Este editor no tiene imagen: ábrelo con «Editar» desde una tarjeta de imágenes de Astraura.</p>;
  }
  return (
    <figure className="flex h-full min-h-64 w-full flex-col items-center justify-center gap-2 overflow-hidden p-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- origen variable (web, data: o blob:) */}
      <img src={url} alt="Imagen en edición" style={estiloDeImagen(valores)} className="max-h-[60dvh] max-w-full object-contain" />
      <figcaption className="text-center text-xs text-muted-foreground">Los ajustes se guardan en la molécula; el archivo original no cambia.</figcaption>
    </figure>
  );
}
