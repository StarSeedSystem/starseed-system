"use client";

// /asamblea/<id>: dónde, cuándo y quién va a una asamblea presencial, con calendario y videollamada.
import { use } from "react";
import { TarjetaAsamblea } from "@/components/democracia/asambleas";

export default function AsambleaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-32 pt-8">
      <TarjetaAsamblea id={id} enPagina />
    </main>
  );
}
