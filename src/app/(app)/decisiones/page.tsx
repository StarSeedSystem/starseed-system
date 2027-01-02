"use client";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bell, Boxes, Landmark, MapPin, Vote, Waypoints, type LucideIcon } from "lucide-react";
import GovernancePanel from "@/components/governance/governance-panel";
import GovNotifications from "@/components/governance/notifications-panel";
import LiquidDelegationPanel from "@/components/governance/liquid-delegation-panel";
import { PropuestaEnlazada } from "@/components/governance/propuesta-enlazada";
import { AsambleasDe } from "@/components/democracia/asambleas";
import { AvisosDemocracia } from "@/components/democracia/avisos-democracia";
import { RecursosPanel } from "@/components/democracia/recursos-panel";
import { TableroVotaciones } from "@/components/democracia/tablero-votaciones";
import { parseProposalParams } from "@/lib/governance/links";
import { AMBITOS, type Ambito } from "@/lib/democracia/votaciones";
import { cn } from "@/lib/utils";

const PESTANAS: { id: string; nombre: string; icono: LucideIcon; frase: string }[] = [
  { id: "votaciones", nombre: "Votaciones", icono: Vote, frase: "Lo que se vota ahora en tus grupos, páginas y eventos, y en toda la red." },
  { id: "decisiones", nombre: "Propuestas", icono: Landmark, frase: "Propuestas con tiempo, participación mínima y umbral. Al aprobarse pueden ejecutar una acción. El voto es público." },
  { id: "asambleas", nombre: "Asambleas", icono: MapPin, frase: "Reuniones en persona para decidir lo importante, también por videollamada." },
  { id: "recursos", nombre: "Recursos", icono: Boxes, frase: "Qué hay disponible, quién lo usa, reservas y voluntarios." },
  { id: "delegacion", nombre: "Delegación", icono: Waypoints, frase: "Presta tu voz a alguien de confianza por temas. La recuperas cuando quieras." },
  { id: "avisos", nombre: "Avisos", icono: Bell, frase: "Lo que te afecta y cuándo quieres que te avisemos." },
];

// Aislado en su propio componente porque Next exige un límite de Suspense alrededor de useSearchParams.
function Contenido() {
  const params = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();
  const { open, initial, scope, scopeRef } = parseProposalParams(params);
  const propuesta = params.get("p") ?? params.get("id");
  const pedida = params.get("tab");
  const deUrl = PESTANAS.some((p) => p.id === pedida) ? pedida! : propuesta || open || initial ? "decisiones" : "votaciones";
  const [activa, setActiva] = useState(deUrl);
  useEffect(() => setActiva(deUrl), [deUrl]);

  const pedido = params.get("ambito") as Ambito | null;
  const ambito: Ambito = pedido && AMBITOS.includes(pedido) ? pedido : "global";
  const ref = ambito === "global" ? null : params.get("ref");
  const actual = PESTANAS.find((p) => p.id === activa)!;

  const abrir = (id: string) => {
    setActiva(id);
    const q = new URLSearchParams(params.toString());
    q.set("tab", id);
    router.replace(`${ruta}?${q}`, { scroll: false });
  };

  return (
    <>
      <div role="tablist" aria-label="Decisiones" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {PESTANAS.map(({ id, nombre, icono: Icono }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`pestana-${id}`}
            aria-selected={activa === id}
            aria-controls="panel-decisiones"
            onClick={() => abrir(id)}
            className={cn(
              "flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-sm transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300",
              activa === id ? "border-emerald-400/60 bg-emerald-500/20 text-white" : "border-white/10 bg-white/5 text-white/80 hover:bg-white/10",
            )}
          >
            <Icono className="h-4 w-4 shrink-0" aria-hidden /> {nombre}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="panel-decisiones" aria-labelledby={`pestana-${activa}`} className="mt-6 space-y-6">
        <p className="max-w-prose text-sm text-white/75">{actual.frase}</p>
        {activa === "votaciones" && (
          <>
            {ambito === "global" && <TableroVotaciones mias ambito="global" ambitoRef={null} titulo="En tus espacios" />}
            <TableroVotaciones ambito={ambito} ambitoRef={ref} titulo={ambito === "global" ? "En toda la red" : "En este espacio"} />
          </>
        )}
        {activa === "decisiones" && (
          <>
            {propuesta && <PropuestaEnlazada id={propuesta} />}
            <GovernancePanel scope={scope} scopeRef={scopeRef} initialProposal={initial} autoOpen={open} />
          </>
        )}
        {activa === "asambleas" && (
          <AsambleasDe siempre titulo="Próximas asambleas" {...(ambito === "global" ? {} : { ambito, ambitoRef: ref, puedeConvocar: true })} />
        )}
        {activa === "recursos" && <RecursosPanel ambito={ambito} ambitoRef={ref} abrir={params.get("r")} titulo={ambito === "global" ? "Recursos de la red" : "Recursos de este espacio"} />}
        {activa === "delegacion" && <LiquidDelegationPanel />}
        {activa === "avisos" && (
          <>
            <AvisosDemocracia />
            <GovNotifications />
          </>
        )}
      </div>
    </>
  );
}

export default function DecisionesPage() {
  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="mx-auto max-w-5xl">
        <h1 className="mb-5 text-2xl font-bold text-emerald-50">Decisiones</h1>
        <Suspense fallback={null}>
          <Contenido />
        </Suspense>
      </div>
    </main>
  );
}
