"use client";
import EdificiosPagina from "@/components/edificios/edificios-pagina";

export default function EdificiosPage() {
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="max-w-6xl mx-auto">
        <h1 className="text-2xl font-bold text-cyan-50">Edificios</h1>
        <p className="text-sm text-white/50 mt-1 mb-6">
          Entornos de trabajo configurables para MetaGenesis, Genesis, PoliGenesis y tus proyectos.
          Organiza pisos como grafo, explora el tablero 2D con datos en tiempo real.
        </p>
        <EdificiosPagina />
      </div>
    </main>
  );
}
