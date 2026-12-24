"use client";

/** Tus límites de gasto: los comprueba la base de datos antes de cada reserva, no esta pantalla. */
import { useState } from "react";
import { AMBITOS_TOPE, SERVICIO_NOMBRE, ponerTope, type AmbitoTope, type Cartera, type Periodo } from "@/lib/servidores-starseed/cuenta";
import { enSemillas } from "@/lib/servidores-starseed/tarifas";
import { Boton, CAMPO, Campo, Eleccion, MensajeError, Tarjeta, useAccion } from "./piezas";

const nombreDe = (a: string) => (a === "todo" ? "Todo junto" : SERVICIO_NOMBRE[a] ?? a);

export function LimitesReales({ cartera: c }: { cartera: Cartera }) {
  const [ambito, setAmbito] = useState<AmbitoTope>("todo");
  const [periodo, setPeriodo] = useState<Periodo>("dia");
  const [texto, setTexto] = useState("");
  const { ocupado, error, hacer } = useAccion();
  const n = Number(texto);
  const vale = texto.trim() !== "" && Number.isFinite(n) && n >= 0;
  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <Tarjeta titulo="Tus límites">
        {c.topes.length === 0 ? <p className="text-sm text-muted-foreground">No has puesto ninguno. Sin límite, el gasto solo se detiene al acabarse las Semillas o al llegar al tope diario del nodo.</p> : (
          <ul className="space-y-2">
            {c.topes.map((t) => (
              <li key={`${t.ambito}-${t.periodo}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2 text-sm">
                <span className="min-w-0"><span className="block font-semibold text-foreground">{nombreDe(t.ambito)}</span><span className="block text-muted-foreground">{enSemillas(t.tope)} al {t.periodo === "dia" ? "día" : "mes"}</span></span>
                <Boton disabled={ocupado} aria-label={`Quitar el límite de ${nombreDe(t.ambito)} al ${t.periodo === "dia" ? "día" : "mes"}`} onClick={() => void hacer(() => ponerTope(t.ambito as AmbitoTope, t.periodo, null))}>Quitar</Boton>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Al llegar a un límite, lo que esté encendido se apaga con sus archivos guardados. Siempre puedes leer y descargar lo tuyo.</p>
      </Tarjeta>
      <Tarjeta titulo="Poner un límite">
        <div className="space-y-4">
          <Campo id="ss-tope-que" etiqueta="Para qué">
            <select id="ss-tope-que" value={ambito} onChange={(e) => setAmbito(e.target.value as AmbitoTope)} className={CAMPO}>{AMBITOS_TOPE.map((a) => <option key={a} value={a}>{nombreDe(a)}</option>)}</select>
          </Campo>
          <Eleccion etiqueta="Cada" opciones={[["dia", "Día"], ["mes", "Mes"]] as const} valor={periodo} alCambiar={setPeriodo} />
          <Campo id="ss-tope-n" etiqueta="Semillas como máximo" ayuda="Con 0 no se gasta nada en eso.">
            <input id="ss-tope-n" type="number" inputMode="decimal" min={0} value={texto} onChange={(e) => setTexto(e.target.value)} className={CAMPO} />
          </Campo>
          <Boton tono="principal" disabled={!vale || ocupado} onClick={() => void hacer(() => ponerTope(ambito, periodo, n)).then((ok) => { if (ok) setTexto(""); })}>Guardar límite</Boton>
          <MensajeError>{error}</MensajeError>
        </div>
      </Tarjeta>
    </div>
  );
}
