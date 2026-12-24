"use client";

/**
 * Servidores StarSeed (SEM1223 · architecture/servidores-starseed-semillas-1223.md): simulador de los servicios
 * opcionales de pago. Para casi todas las cuentas está apagado: no se contrata ni se pide tarjeta. Las cuentas de prueba
 * (NOD1224) usan de verdad los nodos de prueba, con Semillas simuladas.
 */
import { useEffect, useState } from "react";
import { Cloud, FlaskConical, Gauge, Info, Layers, MapPin, Server, SlidersHorizontal, Wallet } from "lucide-react";
import { SectionTabs } from "@/components/ui/section-tabs";
import { NO_DISPONIBLE } from "@/lib/servidores-starseed/interruptores";
import { REGLAS } from "@/lib/servidores-starseed/textos";
import { useCuentaStarseed } from "@/lib/servidores-starseed/cuenta";
import { CarteraReal } from "./cartera-real";
import { CarteraSemillas } from "./cartera-semillas";
import { CasosServidores } from "./casos-servidores";
import { Configurador } from "./configurador";
import { Limites } from "./limites";
import { LimitesReales } from "./limites-reales";
import { ListaLugares } from "./lista-lugares";
import { MiServidor } from "./mi-servidor";
import { AvisoProposito, MensajeError, Tarjeta } from "./piezas";

const PESTANAS = [
  { value: "que-es", label: "Qué es", icon: Info },
  { value: "casos", label: "Para qué usarlo", icon: Layers },
  { value: "lugares", label: "Dónde vive", icon: MapPin },
  { value: "simulador", label: "Simulador", icon: SlidersHorizontal },
  { value: "cartera", label: "Cartera", icon: Wallet },
  { value: "limites", label: "Límites y avisos", icon: Gauge },
];

const PESTANAS_CUENTA = [{ value: "servidor", label: "Mi servidor", icon: Server }, ...PESTANAS];

const SERVICIOS_FUTUROS = [
  ["Almacén en la nube", "Espacio para cerebros privados, de grupo o públicos, desde pocos GB hasta varios TB."],
  ["Neuronas y nodos virtuales", "Un aparato tuyo que vive en un servidor, con el procesador, la memoria y la GPU que elijas."],
  ["Refuerzo para un proceso", "Potencia solo mientras hace falta, para agentes, bots, Genesis, PoliGenesis, vídeo o 3D."],
  ["Modelos de IA en los servidores", "Modelos abiertos que no caben en tu aparato, pagando solo lo que preguntas."],
  ["Abrir o ejecutar en StarSeed", "Desde el clic derecho, con tu aparato ayudando o sin gastar nada de él."],
] as const;

function QueEs({ alSimular }: { alSimular: () => void }) {
  return (
    <div className="space-y-5">
      <AvisoProposito completo />
      <Tarjeta titulo="Lo que se podrá elegir">
        <dl className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
          {SERVICIOS_FUTUROS.map(([nombre, que]) => (
            <div key={nombre} className="min-w-0"><dt className="font-semibold text-foreground">{nombre}</dt><dd className="mt-0.5 leading-relaxed text-muted-foreground">{que}</dd></div>
          ))}
        </dl>
        <button type="button" onClick={alSimular} className="mt-5 inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-primary/60 bg-primary/20 px-4 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <SlidersHorizontal className="size-4" aria-hidden /> Ver mi caso y sus opciones gratis
        </button>
      </Tarjeta>
      <Tarjeta titulo="Reglas de las Semillas">
        <dl className="space-y-3 text-sm">
          {REGLAS.map(([regla, que]) => (
            <div key={regla}><dt className="font-semibold text-foreground">{regla}</dt><dd className="mt-0.5 leading-relaxed text-muted-foreground">{que}</dd></div>
          ))}
        </dl>
      </Tarjeta>
    </div>
  );
}

export function PanelServidoresStarseed() {
  const [elegida, setPestana] = useState("");
  const cuenta = useCuentaStarseed();
  const lista = cuenta.estado === "lista" ? cuenta : null;
  const pestana = lista ? elegida || "servidor" : elegida && elegida !== "servidor" ? elegida : "que-es";
  useEffect(() => {
    const pedida = new URLSearchParams(window.location.search).get("pestana");
    if (pedida && PESTANAS_CUENTA.some((p) => p.value === pedida)) setPestana(pedida);
  }, []);
  return (
    <main className="min-h-screen px-4 pb-32 pt-8 md:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="space-y-2">
          <h1 className="flex items-center gap-3 text-2xl font-bold text-foreground"><Cloud className="size-6 shrink-0 text-sky-300" aria-hidden /> Servidores StarSeed</h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">Capacidad extra y opcional para cuando tus aparatos no alcancen. StarSeed OS sigue completo y gratuito sin ella.</p>
          {lista?.cartera.prueba
            ? <p className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-sm text-amber-100"><FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden /> Modo de prueba: los servicios son reales y las compras, simuladas. No se cobra nada.</p>
            : !lista && <p className="inline-block rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-sm text-amber-100">{NO_DISPONIBLE}</p>}
          {cuenta.estado === "error" && <MensajeError>{cuenta.motivo}</MensajeError>}
        </header>
        <SectionTabs items={lista ? PESTANAS_CUENTA : PESTANAS} value={pestana} onValueChange={setPestana} ariaLabel="Secciones de Servidores StarSeed" />
        {pestana === "servidor" && lista && <MiServidor cartera={lista.cartera} nodos={lista.nodos} />}
        {pestana === "que-es" && <QueEs alSimular={() => setPestana("casos")} />}
        {pestana === "casos" && <CasosServidores />}
        {pestana === "lugares" && <ListaLugares />}
        {pestana === "simulador" && <Configurador />}
        {pestana === "cartera" && (lista ? <CarteraReal cartera={lista.cartera} /> : <CarteraSemillas />)}
        {pestana === "limites" && (lista ? <LimitesReales cartera={lista.cartera} /> : <Limites />)}
      </div>
    </main>
  );
}

export default PanelServidoresStarseed;
