"use client";

// La propuesta que trae el enlace de un aviso (/decisiones?p=<id>), arriba del todo. Antes el aviso abría la
// página general y había que buscarla a mano en la lista, que además solo enseña la red entera.
import { useCallback, useEffect, useState } from "react";
import ProposalCard from "@/components/governance/proposal-card";
import { Aviso, Cargando } from "@/components/democracia/comun";
import { senalEsencial } from "@/lib/consumo/guardian";
import type { Proposal } from "@/lib/governance/types";
import { createClient } from "@/utils/supabase/client";

export function PropuestaEnlazada({ id }: { id: string }) {
  const [p, setP] = useState<Proposal | null>(null);
  const [error, setError] = useState<string | null>(null);

  const leer = useCallback(async () => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return setError("Ese enlace no lleva a ninguna propuesta.");
    setError(null);
    const { data, error: e } = await createClient().from("proposals").select("*").eq("id", id).abortSignal(senalEsencial()).maybeSingle();
    if (e) setError("No se pudo abrir la propuesta del aviso.");
    else if (!data) setError("Esa propuesta ya no existe o no tienes acceso a ella.");
    else setP(data as Proposal);
  }, [id]);
  useEffect(() => { setP(null); void leer(); }, [leer]);

  return (
    <section aria-label="Propuesta del aviso" className="space-y-2">
      <h2 className="text-lg font-semibold text-white">Propuesta abierta desde el enlace</h2>
      {error ? <Aviso tono="error" alReintentar={() => void leer()}>{error}</Aviso> : p ? <ProposalCard proposal={p} onChange={() => void leer()} /> : <Cargando />}
    </section>
  );
}
