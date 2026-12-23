"use client";

/**
 * Historial del control directo (FF-APP-80..84). El registro guardado no lleva la petición ni el texto
 * de las líneas: solo la última sesión de esta pestaña los tiene (en memoria) y solo ella se repite.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `HistoryView.swift`.
 */

import { useCallback, useEffect, useState, type ButtonHTMLAttributes } from "react";
import type { ControladorControlUI, EstadoControlUI } from "@/lib/control-directo/control-ui";
import { leerAjustesControl } from "@/lib/control-directo/perfil";
import { redactar } from "@/lib/control-directo/redactar";
import { leerRegistro, type EventoRegistro } from "@/lib/control-directo/registro";
import { AlmacenRegistro, type ResumenSesion, type SesionGuardada } from "@/lib/control-directo/registro-almacen";
import { repetirEnEnsayo, type RegistroSesion } from "@/lib/control-directo/repetir";

const ESTADO: Record<NonNullable<ResumenSesion["estado"]>, string> = {
  done: "Hecha", asked: "Preguntó", stuck: "Atascada", stopped: "Parada", paused: "En pausa",
  needs_confirmation: "Esperaba confirmación", error: "Error", budget: "Sin presupuesto", unverified: "Sin comprobar",
};
const RELOJES = [["observacion", "Observación"], ["transporte", "Transporte"], ["inferencia", "Inferencia"], ["envio", "Envío"], ["respuesta", "Respuesta"], ["retorno", "Retorno"]] as const;

const duracion = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1).replace(".", ",")} s`);
const fecha = (t: number) => new Date(t).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });

/** La petición y el plan de la sesión `id`, si sigue en la memoria de la caja. */
export function sesionEnMemoria(c: ControladorControlUI, s: EstadoControlUI, id: string): RegistroSesion | null {
  const ultima = leerRegistro(c.registro.lineas[c.registro.lineas.length - 1] ?? "")[0]?.sesion;
  if (ultima !== id || s.corriendo || s.avisoSalida || !s.final || !s.plan.length) return null;
  return { peticion: s.peticion, plan: s.plan, final: s.final, turnos: Math.max(...s.plan.map((l) => l.turno)) };
}

/** Una fila por línea; los eventos `timing` traen los relojes que llegaron después. */
function filasDe(lineas: string[]) {
  const filas = new Map<number, Extract<EventoRegistro, { ev: "line" }>>();
  for (const e of leerRegistro(lineas.join("\n"))) {
    if (e.ev === "line") filas.set(e.indice, e);
    else if (e.ev === "timing" && filas.has(e.indice)) filas.set(e.indice, { ...filas.get(e.indice)!, relojes: e.relojes });
  }
  return [...filas.values()].sort((a, b) => a.indice - b.indice);
}

const Boton = (p: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button type="button" {...p} className="min-h-[44px] cursor-pointer rounded-xl border border-white/15 px-3 text-[12px] text-white/85 transition duration-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none" />
);

export type HistorialControlProps = { almacen?: Pick<AlmacenRegistro, "listar" | "leer" | "borrar">; recordada?: (id: string) => RegistroSesion | null };

export function HistorialControl({ almacen: dado, recordada = () => null }: HistorialControlProps) {
  const [almacen] = useState(() => dado ?? new AlmacenRegistro({ historial: leerAjustesControl().historial }));
  const [sesiones, setSesiones] = useState<ResumenSesion[] | null>(null);
  const [abierta, setAbierta] = useState<SesionGuardada | null>(null);
  const [ensayo, setEnsayo] = useState<string[] | null>(null);
  const [aviso, setAviso] = useState("");
  const cargar = useCallback(() => almacen.listar().then(setSesiones, () => setAviso("No se pudo abrir el historial en esta neurona.")), [almacen]);
  useEffect(() => void cargar(), [cargar]);
  const abrir = async (id: string) => {
    setEnsayo(null);
    const s = abierta?.id === id ? null : await almacen.leer(id);
    setAbierta(s);
    setAviso(s || abierta?.id === id ? "" : "No se pudo leer esa sesión.");
  };
  const copiar = (s: SesionGuardada) => Promise.resolve()
      .then(() => navigator.clipboard.writeText(s.lineas.map((l) => redactar(l)).join("\n")))
      .then(() => setAviso("Registro copiado, sin secretos."), () => setAviso("No se pudo copiar el registro."));
  const repetir = async (r: RegistroSesion) => {
    setAviso("Repitiendo en ensayo…");
    try {
      const res = await repetirEnEnsayo(r);
      setEnsayo(res.plan.map((l) => `${l.linea} · ${l.veredicto}`));
      setAviso("Ensayo terminado: no se ha tocado nada.");
    } catch { setAviso("No se pudo repetir en ensayo."); }
  };
  const borrar = (id: string) => almacen.borrar(id).then(() => { setAbierta(null); setAviso("Sesión borrada."); return cargar(); }, () => setAviso("No se pudo borrar la sesión."));

  return (
    <section aria-label="Historial del control directo" className="space-y-1.5 text-[12px]">
      <p role="status" className="text-white/60">{aviso}</p>
      {sesiones?.length === 0 && <p className="text-white/60">Todavía no hay sesiones guardadas en esta neurona.</p>}
      <ul aria-label="Sesiones" className="space-y-1">
        {sesiones?.map((s) => {
          const memoria = recordada(s.id);
          const detalle = abierta?.id === s.id ? abierta : null;
          return (
            <li key={s.id} className="rounded-xl border border-white/10 bg-white/[0.03]">
              <button type="button" aria-expanded={!!detalle} onClick={() => void abrir(s.id)} className="min-h-[44px] w-full cursor-pointer px-2.5 py-1 text-left hover:bg-white/5">
                <span className="block text-white/90">{fecha(s.fecha)} · {s.estado ? ESTADO[s.estado] : "Sin cerrar"} · {duracion(s.duracionMs)}</span>
                <span className="block truncate text-[10.5px] text-white/55">{memoria ? memoria.peticion : "Petición no guardada"}</span>
              </button>
              {detalle && (
                <div className="space-y-1.5 px-2.5 pb-2">
                  <div className="overflow-x-auto">
                    <table aria-label="Tiempos (ms)" className="w-full whitespace-nowrap text-right font-mono text-[10px]">
                      <thead className="text-white/55"><tr><th className="pr-2 text-left">Línea (ms)</th>{RELOJES.map(([k, n]) => <th key={k} className="px-1">{n}</th>)}</tr></thead>
                      <tbody>
                        {filasDe(detalle.lineas).map((f) => (
                          <tr key={f.indice}>
                            <th scope="row" className="pr-2 text-left font-normal">{f.indice}. {f.verbo}{f.largo !== undefined && ` (${f.largo} car.)`} · {f.veredicto}</th>
                            {RELOJES.map(([k]) => <td key={k} className="px-1">{f.relojes?.[k] ?? "—"}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <Boton disabled={!memoria} onClick={() => memoria && void repetir(memoria)}>Repetir en ensayo</Boton>
                    <Boton onClick={() => void copiar(detalle)}>Copiar registro</Boton>
                    <Boton onClick={() => void borrar(s.id)}>Borrar</Boton>
                  </div>
                  {!memoria && <p className="text-[10.5px] text-white/55">Solo se puede repetir la última sesión de esta pestaña: el texto de las líneas no se guarda.</p>}
                  {ensayo && <ol aria-label="Resultado del ensayo" className="font-mono text-[10.5px] text-white/80">{ensayo.map((l, i) => <li key={i}>{l}</li>)}</ol>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
