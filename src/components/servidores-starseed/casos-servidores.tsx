"use client";

/** Para qué sirve cada capa de pago y cuánto costaría en tu caso (SEM1224). Primero la opción gratis; elegir no contrata nada. */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, RotateCcw } from "lucide-react";
import { CAPAS, CASOS, PRECIOS_EJEMPLO, casoPorId, costeCapa, costeCaso, ponerCaso, useCasos, type CapaId, type Eleccion } from "@/lib/servidores-starseed/casos";
import { useCuentaStarseed } from "@/lib/servidores-starseed/cuenta";
import { HORAS_MES, enSemillas, enSemillasFino } from "@/lib/servidores-starseed/tarifas";
import { cn } from "@/lib/utils";
import { AvisoEjemplo, Boton, Deslizador, TARJETA } from "./piezas";

const FOCO = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary";
const cantidad = (id: CapaId, n: number) => (id === "almacen" && n >= 1000 ? `${n / 1000} TB` : `${n.toLocaleString("es-MX")} ${CAPAS[id].unidad}`);

/** `compacto` va dentro de la guía de introducción: una lista corta y sin salir de ella. */
export function CasosServidores({ compacto = false }: { compacto?: boolean }) {
  const [id, setId] = useState(CASOS[0].id);
  const guardados = useCasos();
  // La guía no pregunta a la base: usa los precios de ejemplo si la cartera no se había leído ya.
  const cuenta = useCuentaStarseed(!compacto);
  const lista = cuenta.estado === "lista";
  useEffect(() => {
    const pedido = compacto ? undefined : casoPorId(new URLSearchParams(window.location.search).get("caso"));
    if (pedido) setId(pedido.id);
  }, [compacto]);
  const caso = casoPorId(id)!;
  const elegido: Eleccion = guardados[id] ?? caso.sugeridas;
  const precios = lista ? cuenta.cartera.tarifa : PRECIOS_EJEMPLO;
  const total = costeCaso(elegido, precios);
  const capas = [...(Object.keys(caso.sugeridas) as CapaId[]), ...caso.otras];
  const poner = (capa: CapaId, n: number | null) => {
    const { [capa]: _antes, ...resto } = elegido;
    ponerCaso(id, n === null ? resto : { ...resto, [capa]: n });
  };
  return (
    <div className="space-y-4 text-left">
      <div role="group" aria-label="Para qué lo quieres" className={cn("grid grid-cols-1 gap-2", compacto ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3")}>
        {CASOS.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === id} onClick={() => setId(c.id)}
            className={cn("min-h-11 cursor-pointer rounded-xl border px-3 py-2 text-left text-sm transition-colors duration-150", FOCO,
              c.id === id ? "border-primary/60 bg-primary/20 font-semibold text-foreground" : "border-border/60 text-muted-foreground hover:bg-foreground/10 hover:text-foreground")}>
            {c.titulo}
          </button>
        ))}
      </div>
      <section aria-label={caso.titulo} className={cn(TARJETA, "min-w-0 space-y-4")}>
        <dl className="space-y-3 text-sm">
          <div><dt className="font-semibold text-emerald-200">Gratis</dt><dd className="mt-0.5 leading-relaxed text-foreground/90">{caso.gratis}</dd></div>
          <div><dt className="font-semibold text-foreground">Cuándo compensa un servidor</dt><dd className="mt-0.5 leading-relaxed text-muted-foreground">{caso.cuando}</dd></div>
        </dl>
        <ul className="divide-y divide-border/50">
          {capas.map((capa) => {
            const c = CAPAS[capa], n = elegido[capa], puesta = n !== undefined;
            return (
              <li key={capa} className="py-3">
                <label className="flex min-h-11 cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={puesta} onChange={(e) => poner(capa, e.target.checked ? caso.sugeridas[capa] ?? c.min : null)} className={cn("mt-0.5 size-5 shrink-0 cursor-pointer accent-primary", FOCO)} />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="flex flex-wrap items-baseline gap-x-2 font-medium text-foreground">{c.nombre}{!c.lista && <span className="text-xs font-normal text-amber-200">Próximamente</span>}</span>
                    <span className="block leading-relaxed text-muted-foreground">{c.que}</span>
                  </span>
                  {puesta && <span className="shrink-0 text-sm tabular-nums text-foreground">{enSemillasFino(costeCapa(capa, elegido, precios))}</span>}
                </label>
                {puesta && c.max > c.min && (
                  <div className="pl-8"><Deslizador id={`ss-c-${id}-${capa}`} etiqueta="Cantidad al mes" min={c.min} max={c.max} paso={c.paso} valor={n} texto={capa === "neurona" && n === HORAS_MES ? "Siempre encendida" : cantidad(capa, n)} alCambiar={(v) => poner(capa, v)} /></div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="flex items-baseline justify-between gap-3 border-t border-border/60 pt-3 text-sm text-foreground"><span>Al mes, como mucho</span><output className="text-lg font-bold tabular-nums">{total ? enSemillas(total) : "Gratis"}</output></p>
        <AvisoEjemplo>{lista ? "Precios de prueba de hoy. Elegir capas aquí no contrata ni gasta nada." : "Precios de ejemplo. Elegir capas aquí no contrata ni cobra nada."}</AvisoEjemplo>
        <div className="flex flex-wrap gap-2">
          {!compacto && <Link href={caso.ir.ruta} className={cn("inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-primary/60 bg-primary/20 px-4 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-primary/30", FOCO)}>{caso.ir.texto} <ArrowRight className="size-4" aria-hidden /></Link>}
          {guardados[id] && <Boton onClick={() => ponerCaso(id, null)}><RotateCcw className="size-4" aria-hidden /> Volver a lo sugerido</Boton>}
        </div>
      </section>
    </div>
  );
}
