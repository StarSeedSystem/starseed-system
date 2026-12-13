"use client";

// src/app/(app)/pizarras/page.tsx
// StarSeed · Pizarras — Hub de centros de trabajo infinitos. Agrupa varias
// pizarras (lienzos) en centros de trabajo: guardar, exportar, compartir y
// almacenar en bibliotecas/folders, con vista libre, mapa mental o cerebro,
// junto a tus dashboards.

import { Suspense } from "react";
import { ArchivoCanalEnPagina } from "@/components/mando/espacio/banda-archivo-canal";
import WorkCenters from "@/components/canvas/work-centers";
import { PizarraDesignActions } from "@/components/integrations/pizarra-design-actions";
import { BarraDisenoPizarraAbierta } from "@/components/integrations/barra-diseno-pizarra-abierta";

export default function PizarrasPage() {
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold text-amber-50">Pizarras · Centros de trabajo</h1>
        <p className="text-sm text-white/50 mt-1 mb-6">
          Centros infinitos que agrupan varias pizarras: guarda, exporta, comparte y almacena en bibliotecas y folders. Míralos como mapa mental o vista cerebro, junto a tus dashboards.
        </p>
        {/* Archivo de un canal (`?canal=&ruta=`): las pizarras no importan archivos, así que se muestra y se copia. */}
        <Suspense fallback={null}>
          <div className="mb-4 empty:hidden">
            <ArchivoCanalEnPagina aviso="Las Pizarras aún no reciben archivos: copia el texto o abre la imagen y llévalos a la pizarra a mano." />
          </div>
        </Suspense>
        {/* Accesos a diseño/documentos (Penpot / AppFlowy) si hay conexión. */}
        <PizarraDesignActions />
        {/* Herramientas de diseño abierto para pizarras (Penpot, tldraw, Excalidraw, Inkscape) y enlace a storyboards/contactos. */}
        <BarraDisenoPizarraAbierta />
        <WorkCenters />
      </div>
    </main>
  );
}
