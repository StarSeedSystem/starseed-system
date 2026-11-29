"use client";

/**
 * Tarjeta de neurona de Cerebros › Neuronas (CER1128A). La neurona es el «apellido» (la cuenta del aparato
 * en la red) y cada aparato, una fila con su color, @ID único y estado de sincronización.
 * Acciones a la vista: Ajustes, Renombrar y, en la neurona donde está ESTE aparato, Mover a otra neurona y
 * Desvincular (con 2+ aparatos; crea una neurona propia). Los efectos los hace quien monta la tarjeta.
 */

import { useState } from "react";
import { Pencil, Settings2, Unlink, ArrowRightLeft, Palette } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { aparatosDe, colorAparatoDe } from "@/lib/neurons/aparatos-de-neurona";
import type { Neuron } from "@/lib/neurons/neurons";
import AparatoFila from "@/components/cerebro/aparato-fila";
import IdentidadEsteAparato from "@/components/cerebro/identidad-este-aparato";

export interface NeuronaTarjetaProps {
  neurona: Neuron;
  ahora: number;
  /** Id de sincronización de ESTE aparato (para saber cuál fila es la mía). */
  esteAparatoId?: string;
  seleccionada?: boolean;
  onSeleccionar?: (id: string) => void;
  onAbrirFicha: (id: string) => void;
  onRenombrar?: (id: string, nombre: string) => void | Promise<void>;
  /** ESTE aparato deja la neurona y crea una propia. */
  onDesvincularEste?: (id: string) => void | Promise<void>;
  /** ESTE aparato pasa a otra neurona de la cuenta. */
  onMoverEste?: (destinoId: string) => void | Promise<void>;
  /** Otras neuronas de la cuenta, para elegir destino. */
  destinos?: readonly { id: string; nombre: string }[];
}

const btn = "h-10 min-h-10 cursor-pointer gap-1.5 text-xs transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-cyan-300";

export default function NeuronaTarjeta({ neurona: n, ahora, esteAparatoId, seleccionada = false, onSeleccionar, onAbrirFicha, onRenombrar, onDesvincularEste, onMoverEste, destinos = [] }: NeuronaTarjetaProps) {
  const [modo, setModo] = useState<"ninguno" | "renombrar" | "desvincular" | "mover" | "identidad">("ninguno");
  const [nombre, setNombre] = useState(n.name);
  const [destino, setDestino] = useState("");
  const aparatos = aparatosDe(n.capabilities);
  const tieneEste = !!esteAparatoId && aparatos.some((a) => a.id === esteAparatoId);
  const puedeDesvincular = tieneEste && aparatos.length > 1 && !!onDesvincularEste;
  const puedeMover = tieneEste && destinos.length > 0 && !!onMoverEste;
  const acento = aparatos.length ? colorAparatoDe(aparatos.find((a) => a.id === esteAparatoId) ?? aparatos[0]) : "#64748b";
  const cerrar = () => setModo("ninguno");
  const estado = n.isThisDevice ? "Este aparato" : n.online ? "En línea" : "Desconectada";

  return (
    <li className="flex h-full flex-col gap-2 rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur transition-colors duration-200 hover:bg-white/[0.08]" data-testid="neurona-item" style={{ boxShadow: `inset 0 3px 0 ${acento}` }}>
      <div className="flex items-start gap-2">
        {onSeleccionar && <Checkbox checked={seleccionada} onCheckedChange={() => onSeleccionar(n.id)} aria-label={`Elegir ${n.name}`} className="mt-1" />}
        <div className="min-w-0 flex-1">
          <h4 className="break-words text-base font-semibold leading-snug text-white" data-testid="neurona-nombre">{n.name}</h4>
          <p className="break-words text-[11px] text-white/60">{[n.capabilities.platform, n.kind, n.capabilities.browser].filter(Boolean).join(" · ")}</p>
        </div>
        <Badge variant={n.online ? "default" : "outline"} className="shrink-0 text-[11px]" data-testid="neurona-estado">
          <span className={`mr-1 inline-block size-1.5 rounded-full ${n.online ? "bg-emerald-300" : "bg-white/40"}`} aria-hidden />
          {estado}
        </Badge>
      </div>
      {aparatos.length > 0 ? (
        <ul className="flex-1 space-y-1.5" aria-label={`Aparatos de ${n.name}`}>
          {aparatos.map((a) => <AparatoFila key={a.id} aparato={a} ahora={ahora} esEste={a.id === esteAparatoId} neuronaEnLinea={n.online === true} />)}
        </ul>
      ) : (
        <p className="flex-1 rounded-xl border border-dashed border-white/15 p-2 text-[11px] text-white/60" data-testid="sin-aparatos">
          Esta neurona aún no ha anunciado sus aparatos. Aparecerán cuando se abra StarSeed en ellos.
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        <Button size="sm" variant="outline" className={btn} onClick={() => onAbrirFicha(n.id)}><Settings2 className="size-4" aria-hidden />Ajustes</Button>
        {onRenombrar && <Button size="sm" variant="outline" className={btn} aria-expanded={modo === "renombrar"} onClick={() => setModo("renombrar")}><Pencil className="size-4" aria-hidden />Renombrar</Button>}
        {tieneEste && <Button size="sm" variant="outline" className={btn} aria-expanded={modo === "identidad"} onClick={() => setModo(modo === "identidad" ? "ninguno" : "identidad")}><Palette className="size-4" aria-hidden />ID y color</Button>}
        {puedeMover && <Button size="sm" variant="outline" className={btn} aria-expanded={modo === "mover"} onClick={() => setModo("mover")}><ArrowRightLeft className="size-4" aria-hidden />Mover a otra neurona</Button>}
        {puedeDesvincular && <Button size="sm" variant="outline" className={`${btn} border-amber-300/40 text-amber-100`} aria-expanded={modo === "desvincular"} onClick={() => setModo("desvincular")}><Unlink className="size-4" aria-hidden />Desvincular aparato</Button>}
      </div>
      {modo === "renombrar" && (
        <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (nombre.trim()) { void onRenombrar?.(n.id, nombre.trim()); cerrar(); } }}>
          <Input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} aria-label={`Nuevo nombre de ${n.name}`} className="h-10 min-w-0 flex-1" />
          <Button type="submit" size="sm" className={btn} disabled={!nombre.trim()}>Guardar</Button>
          <Button type="button" size="sm" variant="ghost" className={btn} onClick={cerrar}>Cancelar</Button>
        </form>
      )}
      {modo === "identidad" && <IdentidadEsteAparato onCerrar={cerrar} />}
      {modo === "mover" && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-white/15 bg-black/25 p-2 text-xs text-white/80" role="group" aria-label="Mover este aparato">
          <label className="flex min-w-0 flex-1 flex-col gap-1">Neurona de destino
            <select className="h-10 cursor-pointer rounded-lg border border-white/15 bg-black/30 px-2 text-sm text-white" value={destino} onChange={(e) => setDestino(e.target.value)}>
              <option value="">Elige una neurona…</option>
              {destinos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
            </select>
          </label>
          <Button size="sm" className={btn} disabled={!destino} onClick={() => { void onMoverEste?.(destino); cerrar(); }}>Mover aquí</Button>
          <Button size="sm" variant="ghost" className={btn} onClick={cerrar}>Cancelar</Button>
        </div>
      )}
      {modo === "desvincular" && (
        <div role="alertdialog" aria-label="Confirmar desvincular" className="space-y-2 rounded-xl border border-amber-300/30 bg-amber-300/10 p-2 text-xs text-amber-100" data-testid="confirmar-desvincular">
          <p>Este aparato dejará «{n.name}» y tendrá su neurona propia. Nada se borra: puedes volver a moverlo cuando quieras.</p>
          <div className="flex gap-2">
            <Button size="sm" className={btn} onClick={() => { void onDesvincularEste?.(n.id); cerrar(); }}>Sí, desvincular</Button>
            <Button size="sm" variant="ghost" className={btn} onClick={cerrar}>Cancelar</Button>
          </div>
        </div>
      )}
    </li>
  );
}
