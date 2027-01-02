"use client";

// /votacion/<id>: una votación con su enlace propio. Con ?pantalla=1 se ve en grande, para un proyector o una tele.
import { Suspense, use } from "react";
import { useSearchParams } from "next/navigation";
import { TarjetaVotacion } from "@/components/democracia/tarjeta-votacion";
import { Cargando } from "@/components/democracia/comun";

function Contenido({ id }: { id: string }) {
  const pantalla = useSearchParams().get("pantalla") === "1";
  return <TarjetaVotacion id={id} pantalla={pantalla} enPagina />;
}

export default function VotacionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-32 pt-8">
      <Suspense fallback={<Cargando />}><Contenido id={id} /></Suspense>
    </main>
  );
}
