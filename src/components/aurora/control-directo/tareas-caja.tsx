"use client";

/**
 * Las tareas del control directo en la caja del orbe (activa, cola y últimas hechas) y las notas de esta app.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/PopoverView.swift` (tarea en curso) y `FreefallCore/CommandBox.swift`.
 * Escrito desde la descripción del encargo: falta cotejarlo con el original.
 */

import { Check, NotebookText, Play, Trash2, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
import { ALMACEN, limpiarNota } from "@/lib/control-directo/notas-app";
import { TAREAS_NEURONA, type AlmacenTareas, type Tarea } from "@/lib/control-directo/tareas";

const MAX_COLA = 5;
const MAX_HECHAS_VISTA = 3;
const FOCO = "rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300";
const FILA = "flex min-h-[44px] items-center gap-1 rounded-xl border py-1 pl-2.5 pr-1";
const ETIQUETA: Record<Tarea["estado"], string> = { activa: "Activa", cola: "En cola", hecha: "Hecha" };

const leer = (a: AlmacenTareas) => ({ activa: a.activa(), enCola: a.enCola(), hechas: a.hechas() });

function Boton({ className, ...resto }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const base = "inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1 px-2 text-[12px] font-medium text-white/75 transition duration-200 hover:bg-white/10 hover:text-white motion-reduce:transition-none";
  return <button type="button" className={cn(base, FOCO, className)} {...resto} />;
}

/** `almacen`: por defecto, las tareas de esta neurona. `app`: el nombre que usa la sesión (`APP_STARSEED`). */
export function TareasCaja({ almacen = TAREAS_NEURONA, app = "StarSeed OS" }: { almacen?: AlmacenTareas; app?: string }) {
  const [vista, setVista] = useState(() => leer(almacen));
  const titulo = useRef<HTMLHeadingElement | null>(null);
  const aviso = useRef<HTMLParagraphElement | null>(null);
  const devolverFoco = useRef(false);
  const idTitulo = useId();

  useEffect(() => {
    setVista(leer(almacen));
    return almacen.suscribir(() => setVista(leer(almacen)));
  }, [almacen]);

  // El botón pulsado desaparece con el cambio: el foco pasa al título (o al aviso, si no quedan tareas).
  useEffect(() => {
    if (devolverFoco.current) (titulo.current ?? aviso.current)?.focus();
    devolverFoco.current = false;
  }, [vista]);

  const { activa, enCola, hechas } = vista;
  const filas = [...(activa ? [activa] : []), ...enCola.slice(0, MAX_COLA), ...hechas.slice(-MAX_HECHAS_VISTA).reverse()];
  const boton = (verbo: string, t: Tarea, hacer: (id: number) => boolean) => ({
    "aria-label": `${verbo}: ${t.texto}`,
    title: verbo,
    onClick: () => void (devolverFoco.current = hacer.call(almacen, t.id)),
  });

  return (
    <>
      <p ref={aviso} tabIndex={-1} className="sr-only" aria-live="polite">{activa ? `Tarea activa: ${activa.texto}` : ""}</p>
      {filas.length > 0 && (
        <section aria-labelledby={idTitulo}>
          <h3 ref={titulo} id={idTitulo} tabIndex={-1} className={cn("mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-white/60", FOCO)}>Tareas</h3>
          <ol aria-labelledby={idTitulo} className="space-y-1">
            {filas.map((t) => (
              <li key={t.id} aria-current={t.estado === "activa" ? "true" : undefined} className={cn(FILA, t.estado === "activa" ? "border-cyan-300/50 bg-cyan-500/15" : "border-white/10 bg-white/[0.03]")}>
                <div className="min-w-0 flex-1 text-[12px] leading-snug">
                  <p className="break-words text-white/90">{t.texto}</p>
                  <p className={cn("text-[10.5px]", t.estado === "activa" ? "text-cyan-100" : "text-white/60")}>{ETIQUETA[t.estado]}</p>
                </div>
                {t.estado === "activa" && <Boton {...boton("Terminar", t, almacen.terminar)}><Check aria-hidden className="h-4 w-4" /> Terminar</Boton>}
                {t.estado === "cola" && <Boton {...boton("Activar", t, almacen.activar)}><Play aria-hidden className="h-3.5 w-3.5" /> Activar</Boton>}
                {t.estado !== "hecha" && <Boton {...boton("Descartar", t, almacen.descartar)}><X aria-hidden className="h-4 w-4" /></Boton>}
              </li>
            ))}
          </ol>
          {enCola.length > MAX_COLA && <p className="mt-1 text-[11px] text-white/60">y {enCola.length - MAX_COLA} más en cola</p>}
        </section>
      )}
      {(filas.length > 0 || ALMACEN.has(app)) && <NotasDeApp app={app} />}
    </>
  );
}

/** Se leen al pintar: el almacén de notas no avisa de los cambios. */
function NotasDeApp({ app }: { app: string }) {
  const [abiertas, setAbiertas] = useState(false);
  const [, repintar] = useState(0);
  const enlace = useRef<HTMLDivElement | null>(null);
  const notas = ALMACEN.get(app) ?? [];

  const borrar = (indice: number) => {
    const quedan = notas.filter((n, i) => i !== indice && n.trim());
    if (quedan.length > 0) ALMACEN.set(app, quedan);
    else ALMACEN.delete(app);
    repintar((n) => n + 1);
    enlace.current?.querySelector("button")?.focus();
  };

  return (
    <div ref={enlace}>
      <Boton aria-expanded={abiertas} onClick={() => setAbiertas(!abiertas)} className="underline underline-offset-2">
        <NotebookText aria-hidden className="h-4 w-4" /> Notas de esta app
      </Boton>
      {abiertas && !notas.some((n) => n.trim()) && <p className="px-2 text-[11.5px] text-white/60">No hay notas de esta app.</p>}
      {abiertas && (
        <ul aria-label="Notas de esta app" className="space-y-1">
          {notas.map((nota, i) => nota.trim() && (
            <li key={`${i}-${nota}`} className={cn(FILA, "border-white/10 bg-white/[0.03]")}>
              <p className="min-w-0 flex-1 break-words text-[12px] text-white/90">{limpiarNota(nota) || "Nota oculta: parece una clave o una orden."}</p>
              <Boton aria-label={`Borrar nota ${i + 1}`} title="Borrar" onClick={() => borrar(i)}><Trash2 aria-hidden className="h-4 w-4" /></Boton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
