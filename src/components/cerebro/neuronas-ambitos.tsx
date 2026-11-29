"use client";

/**
 * Cerebros › Neuronas por ámbito (CER1128C): «Mis neuronas», «Mis nodos privados», «Públicas que administro»
 * y «Públicas de las que formo parte», cuatro secciones plegables con contador y UNA búsqueda que filtra las
 * cuatro. Las neuronas usan la misma tarjeta que la lista (CER1128A). Los vacíos explican qué hacer.
 */

import { useMemo, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import NeuronaTarjeta, { type NeuronaTarjetaProps } from "@/components/cerebro/neurona-tarjeta";
import { agruparPorAmbito, filtrarAmbitos, type Ambito, type ElementoAmbito, type NodoFuente } from "@/lib/cerebros/ambitos-neuronas";
import type { Neuron } from "@/lib/neurons/neurons";

const SECCIONES: { id: Ambito; titulo: string; vacio: string; sinFuente: string }[] = [
  { id: "mias", titulo: "Mis neuronas", vacio: "Aún no hay neuronas en tu cuenta. Abre StarSeed en un aparato con tu sesión y aparecerá aquí.", sinFuente: "" },
  { id: "nodosPrivados", titulo: "Mis nodos privados", vacio: "No tienes nodos privados. Crea un cerebro de tu cuenta o de un perfil y conéctale un servidor para verlo aquí.", sinFuente: "No se pudieron leer tus nodos. Inicia sesión o vuelve a intentarlo." },
  { id: "publicasAdministro", titulo: "Públicas que administro", vacio: "No administras nada público. Crea un cerebro para un grupo, una comunidad o una página y aparecerá aquí.", sinFuente: "No se pudieron leer tus nodos públicos. Inicia sesión o vuelve a intentarlo." },
  { id: "publicasParticipo", titulo: "Públicas de las que formo parte", vacio: "Nadie ha compartido contigo un cerebro público todavía. Cuando un grupo, comunidad o página te dé acceso, saldrá aquí.", sinFuente: "No se pudieron leer los nodos compartidos contigo. Inicia sesión o vuelve a intentarlo." },
];

export interface NeuronasAmbitosProps extends Pick<NeuronaTarjetaProps, "esteAparatoId" | "onAbrirFicha" | "onRenombrar" | "onDesvincularEste" | "onMoverEste"> {
  neuronas: readonly Neuron[];
  /** `null` = la fuente de nodos no se pudo leer (se dice, no se inventa). */
  nodos: readonly NodoFuente[] | null;
  yo: string | null;
  ahora?: number;
  onAbrirNodo?: (id: string) => void;
  /** CER1128-DISEÑO · no pintar «Mis neuronas» cuando ya se ven arriba (en «Mis neuronas y sus aparatos»). */
  ocultarMias?: boolean;
}

function NodoFila({ e, onAbrir }: { e: ElementoAmbito; onAbrir?: (id: string) => void }) {
  return (
    <li className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/5 p-3" data-testid="nodo-item">
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-semibold text-white">{e.nombre}</p>
        <p className="text-[11px] text-white/60">{e.aparatos > 0 ? `${e.aparatos} ${e.aparatos === 1 ? "servidor" : "servidores"}` : "Sin servidores conectados"}</p>
      </div>
      <Badge variant="outline" className="text-[11px]">{e.rol === "dueño" ? "Dueño" : e.rol === "administro" ? "Administro" : "Participo"}</Badge>
      {onAbrir && <button type="button" className="h-10 min-h-10 cursor-pointer rounded-lg border border-white/15 px-3 text-xs text-white transition-colors duration-200 hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-cyan-300" onClick={() => onAbrir(e.id)}>Abrir cerebro</button>}
    </li>
  );
}

export default function NeuronasAmbitos({ neuronas, nodos, yo, ahora, esteAparatoId, onAbrirFicha, onRenombrar, onDesvincularEste, onMoverEste, onAbrirNodo, ocultarMias = false }: NeuronasAmbitosProps) {
  const [q, setQ] = useState("");
  const [cerradas, setCerradas] = useState<Partial<Record<Ambito, boolean>>>({ mias: true });
  const todo = useMemo(() => agruparPorAmbito(neuronas, nodos, yo), [neuronas, nodos, yo]);
  const vista = useMemo(() => filtrarAmbitos(todo, q), [todo, q]);
  const buscando = q.trim().length > 0;

  return (
    <div className="space-y-3" data-testid="neuronas-ambitos">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-3 h-4 w-4 text-white/50" aria-hidden />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={ocultarMias ? "Buscar en nodos privados y públicos" : "Buscar en neuronas y nodos"} aria-label="Buscar en todos los ámbitos" className="h-10 pl-8" />
      </div>
      {SECCIONES.filter((s) => !(ocultarMias && s.id === "mias")).map((s) => {
        const sec = vista[s.id];
        const abierta = buscando ? sec.items.length > 0 : !cerradas[s.id];
        const ids = `ambito-${s.id}`;
        return (
          <section key={s.id} className="rounded-2xl border border-white/10 bg-black/20" aria-labelledby={`${ids}-t`}>
            <h3 id={`${ids}-t`} className="m-0">
              <button type="button" className="flex min-h-10 w-full cursor-pointer items-center gap-2 p-3 text-left text-sm font-semibold text-white focus-visible:ring-2 focus-visible:ring-cyan-300" aria-expanded={abierta} aria-controls={ids} onClick={() => setCerradas((c) => ({ ...c, [s.id]: abierta }))}>
                <ChevronDown className={`size-4 shrink-0 transition-transform duration-200 motion-reduce:transition-none ${abierta ? "" : "-rotate-90"}`} aria-hidden />
                <span className="min-w-0 flex-1 break-words">{s.titulo}</span>
                <Badge variant="outline" className="text-[11px]" data-testid={`contador-${s.id}`}>{sec.items.length}</Badge>
              </button>
            </h3>
            {abierta && (
              <div id={ids} className="p-3 pt-0">
                {sec.items.length === 0 ? (
                  <p className="rounded-xl border border-dashed border-white/15 p-3 text-xs text-white/65" data-testid={`vacio-${s.id}`}>
                    {buscando ? "Nada coincide con la búsqueda en esta sección." : sec.motivo ? s.sinFuente : s.vacio}
                  </p>
                ) : s.id === "mias" ? (
                  <ul className="grid grid-cols-1 items-stretch gap-3 min-[640px]:grid-cols-2 min-[1100px]:grid-cols-3">
                    {neuronas.filter((n) => sec.items.some((e) => e.id === n.id)).map((n) => (
                      <NeuronaTarjeta key={n.id} neurona={n} ahora={ahora ?? Date.now()} esteAparatoId={esteAparatoId} onAbrirFicha={onAbrirFicha} onRenombrar={onRenombrar} onDesvincularEste={onDesvincularEste} onMoverEste={onMoverEste} destinos={neuronas.filter((x) => x.id !== n.id).map((x) => ({ id: x.id, nombre: x.name }))} />
                    ))}
                  </ul>
                ) : (
                  <ul className="space-y-2">{sec.items.map((e) => <NodoFila key={e.id} e={e} onAbrir={onAbrirNodo} />)}</ul>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
