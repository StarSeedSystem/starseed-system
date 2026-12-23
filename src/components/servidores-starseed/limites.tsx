"use client";

/** Límites y avisos: se prueba qué pasaría al acercarse al tope. No cambia nada de la cuenta. */
import { useState } from "react";
import { CircleCheck, Circle, OctagonX } from "lucide-react";
import { cn } from "@/lib/utils";
import { PASOS, loQueQueda, pasoDelLimite } from "@/lib/servidores-starseed/cartera";
import { enSemillas } from "@/lib/servidores-starseed/tarifas";
import { AvisoEjemplo, BotonApagado, Deslizador, Tarjeta } from "./piezas";

export function Limites() {
  const [cuenta, setCuenta] = useState(1000);
  const [agente, setAgente] = useState(200);
  const [gastado, setGastado] = useState(130);
  // El agente ha gastado parte de lo que gastó la cuenta: manda el límite que menos deja.
  const queda = loQueQueda([{ limite: cuenta, gastado }, { limite: agente, gastado }]);
  const manda = agente <= cuenta ? agente : cuenta;
  const paso = pasoDelLimite(gastado, manda);
  const pct = manda > 0 ? Math.round((gastado / manda) * 100) : 100;
  return (
    <div className="space-y-5">
      <AvisoEjemplo>Mueve los controles para ver qué haría el sistema. Es una prueba: no guarda ni cambia nada.</AvisoEjemplo>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Tarjeta titulo="Prueba un límite">
          <div className="space-y-4">
            <Deslizador id="ss-lim-cuenta" etiqueta="Límite de la cuenta al mes" max={5000} paso={50} valor={cuenta} texto={enSemillas(cuenta)} alCambiar={setCuenta} />
            <Deslizador id="ss-lim-agente" etiqueta="Límite de un agente al mes" max={2000} paso={50} valor={agente} texto={enSemillas(agente)} alCambiar={setAgente} />
            <Deslizador id="ss-lim-gastado" etiqueta="Lo que ese agente ha gastado" max={2000} paso={10} valor={gastado} texto={enSemillas(gastado)} alCambiar={setGastado} />
          </div>
          <p aria-live="polite" className="mt-4 text-sm text-foreground">
            Manda el límite {agente <= cuenta ? "del agente" : "de la cuenta"}, que es el más estricto. Lleva el {pct} % y le quedan {enSemillas(queda)}.
          </p>
        </Tarjeta>
        <Tarjeta titulo="Qué pasa al acercarse">
          <ol className="space-y-3 text-sm">
            {PASOS.map((p) => {
              const activo = p.paso === paso, pasado = pct >= p.desde;
              return (
                <li key={p.paso} aria-current={activo ? "step" : undefined}
                  className={cn("flex items-start gap-3 rounded-xl border px-3 py-2.5", activo ? "border-amber-400/50 bg-amber-500/15" : "border-border/60")}>
                  {pasado ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
                  <span className="min-w-0"><span className="block font-semibold text-foreground">{p.desde} %</span><span className="block text-muted-foreground">{p.que}</span></span>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Con saldo cero tus archivos quedan 30 días en solo lectura y en ese tiempo puedes descargarlos. Se avisa al empezar, a los 15 días y 3 días antes de borrarlos. La recarga automática vendrá apagada.</p>
        </Tarjeta>
      </div>
      <div className="max-w-sm">
        <BotonApagado motivo="Cuando haya servicios en marcha, este botón los detendrá todos a la vez y guardará su estado."><OctagonX className="size-4" aria-hidden /> Parar todo</BotonApagado>
      </div>
    </div>
  );
}
