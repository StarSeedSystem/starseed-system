"use client";

/** Dónde vive cada cerebro, nodo y neurona de la cuenta (SEM1224). */
import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, Cloud } from "lucide-react";
import { listBrains, type Brain } from "@/lib/brains/brains";
import { agruparPorAmbito } from "@/lib/cerebros/ambitos-neuronas";
import { ALCANCES_PRIVADOS } from "@/lib/cerebros/pestanas";
import { leerCifrado } from "@/lib/cifrado/cerebros";
import { uidActual } from "@/lib/consumo/usuario";
import { listNeurons, type Neuron } from "@/lib/neurons/neurons";
import { claveLugar, useLugares, type Lugar } from "@/lib/servidores-starseed/lugares";
import type { Sujeto } from "@/lib/servidores-starseed/alojar";
import { LugarEnServidor } from "./lugar-en-servidor";
import { Tarjeta } from "./piezas";

const estadoDe = (l: Lugar | undefined, neurona = false) => (!l ? "Sin servidor" : l.papel === "respaldo" ? "Respaldo en el servidor" : neurona ? "Vive en el servidor" : "Vivo en el servidor");
const datosDe = (b: Brain) => ({ sujeto: { tipo: "cerebro", id: b.id, nombre: b.name } as Sujeto, publico: !ALCANCES_PRIVADOS.includes(b.scope), cifrado: !!leerCifrado(b.config)?.activo });

/** La misma elección, dentro de «Fuentes» del cerebro. */
export function LugarDelCerebro({ cerebro }: { cerebro: Brain }) {
  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-black/20 p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-sky-50"><Cloud className="size-4 shrink-0 text-sky-300" aria-hidden /> Servidor StarSeed</h3>
      <p className="text-sm leading-relaxed text-muted-foreground">Opcional. Tu cerebro funciona igual sin él. <Link href="/servidores-starseed?pestana=casos&caso=respaldo" className="cursor-pointer text-foreground underline underline-offset-2">Opciones gratis y costes</Link></p>
      <LugarEnServidor key={cerebro.id} {...datosDe(cerebro)} />
    </div>
  );
}

function Fila({ sujeto, publico, cifrado, lugar }: ReturnType<typeof datosDe> & { lugar: Lugar | undefined }) {
  const [abierta, setAbierta] = useState(false);
  return (
    <li className="py-1">
      <button type="button" aria-expanded={abierta} onClick={() => setAbierta(!abierta)} className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg px-2 text-left text-sm transition-colors duration-150 hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        <span className="min-w-0 flex-1 truncate font-medium text-foreground">{sujeto.nombre}</span>
        <span className={lugar ? "shrink-0 text-sky-200" : "shrink-0 text-muted-foreground"}>{estadoDe(lugar, sujeto.tipo === "neurona")}</span>
        <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none ${abierta ? "rotate-180" : ""}`} aria-hidden />
      </button>
      {abierta && <div className="px-2 pb-3 pt-2"><LugarEnServidor sujeto={sujeto} publico={publico} cifrado={cifrado} /></div>}
    </li>
  );
}

export function ListaLugares() {
  const lugares = useLugares();
  const [todo, setTodo] = useState<{ cerebros: Brain[]; neuronas: Neuron[]; yo: string | null } | null>(null);
  useEffect(() => {
    let vivo = true;
    void Promise.all([listBrains(), listNeurons(), uidActual()]).then(([cerebros, neuronas, yo]) => { if (vivo) setTodo({ cerebros, neuronas, yo }); }, () => { if (vivo) setTodo({ cerebros: [], neuronas: [], yo: null }); });
    return () => { vivo = false; };
  }, []);
  if (!todo) return <Tarjeta><p role="status" className="text-sm text-muted-foreground">Leyendo tus cerebros y neuronas…</p></Tarjeta>;
  // Lo de otras personas lo decide quien lo administra.
  const g = agruparPorAmbito(todo.neuronas, todo.cerebros, todo.yo);
  const porId = new Map(todo.cerebros.map((b) => [b.id, b]));
  const deCerebros = (ids: { id: string }[]) => ids.map((x) => datosDe(porId.get(x.id)!));
  const grupos = [
    ["Cerebros y nodos privados", deCerebros(g.nodosPrivados.items), "Aún no tienes cerebros en tu cuenta."],
    ["Nodos públicos y de grupo que administras", deCerebros(g.publicasAdministro.items), "No administras ninguno."],
    ["Neuronas", todo.neuronas.map((n) => ({ sujeto: { tipo: "neurona", id: n.id, nombre: n.name } as Sujeto, publico: false, cifrado: false })), "Aún no hay neuronas en tu cuenta."],
  ] as const;
  return (
    <div className="space-y-5">
      <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">Cada cerebro, nodo y neurona es tuyo y funciona sin servidores. Si quieres, elige cuáles tienen un respaldo en un servidor StarSeed y cuáles viven allí.</p>
      {grupos.map(([titulo, filas, vacio]) => (
        <Tarjeta key={titulo} titulo={titulo}>
          {filas.length ? <ul className="divide-y divide-border/50">{filas.map((f) => <Fila key={f.sujeto.id} {...f} lugar={lugares[claveLugar(f.sujeto.tipo, f.sujeto.id)]} />)}</ul> : <p className="text-sm text-muted-foreground">{vacio}</p>}
        </Tarjeta>
      ))}
      <Tarjeta titulo="Nodo para tu malla">
        <p className="text-sm leading-relaxed text-muted-foreground">Un punto de encuentro para llamadas o un relevo de estaciones, siempre encendido. <Link href="/servidores-starseed?pestana=servidor" className="cursor-pointer font-medium text-foreground underline underline-offset-2">Crearlo en «Mi servidor»</Link> o <Link href="/servidores-starseed?pestana=casos&caso=llamadas" className="cursor-pointer font-medium text-foreground underline underline-offset-2">ver sus opciones</Link>.</p>
      </Tarjeta>
    </div>
  );
}
