"use client";

/** Cartera de Semillas del simulador: saldo por origen, qué se gasta primero y en qué se fue. */
import { useState } from "react";
import { NOMBRE_ORIGEN, diasRestantes, ordenDeGasto, saldo } from "@/lib/servidores-starseed/cartera";
import { gastosEjemplo, lotesEjemplo } from "@/lib/servidores-starseed/ejemplo";
import { enSemillas, enUsd } from "@/lib/servidores-starseed/tarifas";
import { AvisoEjemplo, AvisoProposito, BotonApagado, Tarjeta } from "./piezas";

const fecha = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric" });

export function CarteraSemillas({ ahora: fijo }: { ahora?: number }) {
  const [ahora] = useState(() => fijo ?? Date.now());
  const lotes = ordenDeGasto(lotesEjemplo(ahora), ahora);
  const total = saldo(lotes, ahora);
  const hoy = gastosEjemplo.reduce((s, g) => s + g.semillas, 0);
  return (
    <div className="space-y-5">
      <AvisoEjemplo>Estos saldos y gastos son de ejemplo. Tu cartera real todavía no existe y nadie puede gastar ni comprar Semillas.</AvisoEjemplo>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Saldo de ejemplo">
          <p className="text-2xl font-bold tabular-nums text-foreground">{enSemillas(total)}</p>
          <p className="text-sm text-muted-foreground">Equivale a {enUsd(total)} de capacidad. Al ritmo de hoy dura {diasRestantes(total, hoy)} días.</p>
          <h4 className="mt-5 text-sm font-semibold text-foreground">Se gastan en este orden</h4>
          <ol className="mt-2 space-y-2.5 text-sm">
            {lotes.map((l, i) => (
              <li key={l.id} className="flex items-start gap-3">
                <span className="w-4 shrink-0 tabular-nums text-muted-foreground">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-foreground">{NOMBRE_ORIGEN[l.origen]}</span>
                  <span className="block text-xs text-muted-foreground">{l.caduca ? `Caducan el ${fecha.format(new Date(l.caduca))}` : "No caducan nunca"}</span>
                </span>
                <span className="shrink-0 tabular-nums text-foreground">{l.restante.toLocaleString("es-MX")}</span>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Las que ganes en el Café con tus recetas entrarán como «ganadas», con un tope al mes.</p>
        </Tarjeta>
        <Tarjeta titulo="Gasto de hoy, de ejemplo">
          <ul className="space-y-2.5 text-sm">
            {gastosEjemplo.map((g) => (
              <li key={g.que} className="flex items-start justify-between gap-3">
                <span className="min-w-0"><span className="block text-foreground">{g.que}</span><span className="block text-xs text-muted-foreground">{g.plano === "primer" ? "Mientras lo usabas" : "En segundo plano"}</span></span>
                <span className="shrink-0 tabular-nums text-foreground">{g.semillas}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 flex justify-between border-t border-border/60 pt-3 text-sm font-semibold text-foreground"><span>Total</span><span className="tabular-nums">{hoy}</span></p>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Antes de empezar se aparta el máximo estimado; al terminar se cobra lo medido y se devuelve lo que sobró.</p>
        </Tarjeta>
      </div>
      <AvisoProposito completo />
      <div className="max-w-sm"><BotonApagado>Comprar Semillas</BotonApagado></div>
    </div>
  );
}
