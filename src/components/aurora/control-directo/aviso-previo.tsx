"use client";

/**
 * Aviso previo de modelos fuera de la neurona: qué sale, a quién y para qué. Aceptar consiente solo lo visto; no hay «cerrar».
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), a través de las reglas ya portadas en `perfil.ts`.
 * Superficie propia (`data-control-directo`): el ejecutor nunca actúa sobre ella.
 */

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import type { ControladorControlUI } from "@/lib/control-directo/control-ui";
import { EVENTO_AJUSTES_CONTROL, leerAjustesControl, receptoresSinConsentimiento, type AjustesControlDirecto, type CapaControl, type ReceptorDatos } from "@/lib/control-directo/perfil";
import { idiomaEfectivo } from "@/lib/idiomas/estado";

export interface AvisoPrevioProps {
  controlador: Pick<ControladorControlUI, "aceptarSalida" | "rechazarSalida">;
  /** Tras aceptar (la caja repite aquí la petición). */
  alAceptar?: () => void;
  alSoloLocal?: () => void;
  /** Sin él, el de la cuenta: inglés si está en inglés, si no español. */
  idioma?: "es" | "en";
  leerAjustes?: () => AjustesControlDirecto;
  /** Pruebas: aceptar eventos sintéticos como de la persona. */
  confiarSinteticos?: boolean;
}

/** Por capa: [qué sale, para qué] en español y en inglés. El reflejo se resuelve aquí: no envía nada. */
const CAPA: Readonly<Record<Exclude<CapaControl, "reflejo">, Record<"es" | "en", readonly [string, string]>>> = {
  decisor: { es: ["La línea que se va a ejecutar y los elementos de la pantalla", "Decidir si es seguro hacerlo"], en: ["The line about to run and the elements on screen", "Decide whether it is safe"] },
  anclaje: { es: ["La instrucción y la captura de la zona", "Encontrar dónde está cada cosa"], en: ["The instruction and a capture of the area", "Find where each thing is"] },
  planificador: { es: ["Tu petición, los elementos de la pantalla y la captura si la hay", "Preparar el plan de pasos"], en: ["Your request, the elements on screen and the capture if any", "Plan the steps"] },
};

const QUIEN_EN: Readonly<Record<string, string>> = { "externos-gratis": "Free external providers (OpenRouter :free and similar)", "externos-pago": "Paid external providers (OpenAI, Anthropic, Google…)" };

const TEXTO = {
  es: {
    titulo: "Antes de seguir: esto saldría de este aparato", quien: "A quién", sale: "Qué sale", para: "Para qué", nada: "Nada", aceptar: "Aceptar y seguir", local: "Solo local",
    nota: "«Solo local»: no se envía nada. Para trabajar sin modelos externos, elige «Local» en las capas de Ajustes › Astraura › Control directo.",
    cambio: "La lista cambió. Revísala antes de aceptar.", rechazado: "No se envió nada: el aviso de salida no se aceptó.",
  },
  en: {
    titulo: "Before you continue: this would leave this device", quien: "Recipient", sale: "What is sent", para: "What for", nada: "Nothing", aceptar: "Accept and continue", local: "Local only",
    nota: "“Local only”: nothing is sent. To work without external models, choose “Local” for each layer in Settings › Astraura › Direct control.",
    cambio: "The list changed. Check it before you accept.", rechazado: "Nothing was sent: you did not accept the notice.",
  },
} as const;

const BOTON = "inline-flex min-h-[44px] flex-1 cursor-pointer items-center justify-center rounded-xl px-3 text-center text-[12px] font-medium transition motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300";
const clave = (lista: readonly ReceptorDatos[]): string => lista.map((r) => r.id).join("|");

export function AvisoPrevio({ controlador, alAceptar, alSoloLocal, idioma, leerAjustes = leerAjustesControl, confiarSinteticos = false }: AvisoPrevioProps) {
  /** Lo que está a la vista: aceptar consiente esto y nada más. */
  const [visto, setVisto] = useState<{ lista: ReceptorDatos[]; lengua: "es" | "en" } | null>(null);
  const [rechazado, setRechazado] = useState<string | null>(null);
  const [cambio, setCambio] = useState(false);
  const local = useRef<HTMLButtonElement | null>(null);
  const leer = useRef(leerAjustes);
  leer.current = leerAjustes;

  useEffect(() => {
    const cargar = () => setVisto({ lista: receptoresSinConsentimiento(leer.current()), lengua: idioma ?? (idiomaEfectivo().codigo.startsWith("en") ? "en" : "es") });
    const eventos = [EVENTO_AJUSTES_CONTROL, "storage"];
    cargar();
    eventos.forEach((e) => window.addEventListener(e, cargar));
    return () => eventos.forEach((e) => window.removeEventListener(e, cargar));
  }, [idioma]);

  const actual = visto ? clave(visto.lista) : "";
  // El foco empieza en la salida segura, también cuando el aviso vuelve.
  useEffect(() => local.current?.focus(), [actual]);

  if (!visto || visto.lista.length === 0) return null;
  const { lista, lengua } = visto;
  const t = TEXTO[lengua];
  const aceptar = (e: MouseEvent) => {
    if (!confiarSinteticos && !e.nativeEvent.isTrusted) return;
    const ahora = receptoresSinConsentimiento(leer.current());
    const distinta = clave(ahora) !== actual;
    setCambio(distinta);
    if (distinta) return setVisto({ lista: ahora, lengua });
    controlador.aceptarSalida();
    setVisto({ lista: receptoresSinConsentimiento(leer.current()), lengua });
    alAceptar?.();
  };
  const soloLocal = () => {
    setRechazado(actual);
    controlador.rechazarSalida();
    alSoloLocal?.();
  };

  return (
    <div data-control-directo="" data-no-traducir={lengua === "en" ? "" : undefined} lang={lengua} role="alertdialog" aria-label={t.titulo} className="w-full min-w-0 space-y-2 rounded-2xl border border-amber-400/40 bg-zinc-950/80 p-2.5 text-[11.5px] leading-snug text-amber-50 backdrop-blur-xl">
      <p className="font-semibold">{t.titulo}</p>
      <table className="w-full table-fixed border-collapse text-left">
        <colgroup><col className="w-[5.5rem]" /><col /></colgroup>
        {lista.map((r) => {
          const capas = r.capas.filter((c): c is keyof typeof CAPA => c !== "reflejo");
          return (
            <tbody key={r.id} className="border-t border-amber-200/20">
              <tr><th scope="rowgroup" colSpan={2} className="break-words pt-2 font-semibold">{t.quien}: {lengua === "en" ? (QUIEN_EN[r.id] ?? r.quien) : r.quien}</th></tr>
              {[t.sale, t.para].map((nombre, i) => (
                <tr key={nombre} className="align-top">
                  <th scope="row" className="py-1 pr-2 font-medium text-amber-200">{nombre}</th>
                  <td className="break-words py-1 text-amber-50/90">{capas.map((c) => CAPA[c][lengua][i]).join(" · ") || t.nada}</td>
                </tr>
              ))}
            </tbody>
          );
        })}
      </table>
      {(cambio || rechazado === actual) && <p role="status" className="font-medium text-amber-200">{rechazado === actual ? t.rechazado : t.cambio}</p>}
      <div className="flex flex-wrap gap-1.5">
        <button type="button" onClick={aceptar} className={cn(BOTON, "bg-amber-500 text-zinc-950 hover:bg-amber-400")}>{t.aceptar}</button>
        <button ref={local} type="button" onClick={soloLocal} className={cn(BOTON, "border border-white/30 text-white hover:bg-white/10")}>{t.local}</button>
      </div>
      <p className="text-[10.5px] text-amber-50/75">{t.nota}</p>
    </div>
  );
}
