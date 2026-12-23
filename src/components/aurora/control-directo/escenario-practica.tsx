"use client";
/**
 * Práctica del control directo (FGU1221D): el control real, con un guion fijo, encerrado en una ventana dibujada.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), demo. Falta cotejarlo con el original.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { crearCompuerta, type AccionControl } from "@/lib/control-directo/compuerta";
import { crearControlDirecto, type ControlDirecto } from "@/lib/control-directo/crear-control";
import { objetivoDeLinea, type RectViewport } from "@/lib/control-directo/objetivo-linea";
import { APP_STARSEED, crearPlanificadorFalso, type LineaPlan } from "@/lib/control-directo/sesion";
import { focoDom, leerTablaDom } from "@/lib/control-directo/tabla-elementos";
import { CapaTinta as ModeloTinta } from "@/lib/control-directo/tinta";
import { anclarTinta } from "@/lib/control-directo/tinta-anclaje";
import { CapaTinta, tintaViva } from "./capa-tinta";
import { Companero } from "./companero";

export type ModoPractica = "ensayo" | "guia" | "conducir";
export interface OpcionesPractica {
  raiz: HTMLElement; modo: ModoPractica; guion: string[]; pausaMs?: number; tinta?: ReturnType<typeof crearTinta>;
  alLinea?: (l: LineaPlan) => void; alApuntar?: (r: RectViewport | null) => void; confirmar?: () => Promise<boolean>;
}
const LISTA = "[data-practica-lista]", FUERA = "Fuera del escenario: la práctica solo actúa dentro de esta ventana.";
const crearTinta = (raiz: HTMLElement) => tintaViva(anclarTinta(new ModeloTinta(), leerTablaDom({ raiz })));
const contiene = (r: DOMRect, x: number, y: number) => x >= r.left && x < r.right && y >= r.top && y < r.bottom;
/** «baja», «pulsa Publicar» y «escribe hola» en la gramática, con los números que tiene ahora el escenario. */
export function guionPractica(raiz: HTMLElement, modo: ModoPractica = "ensayo"): string[] {
  const { entradas } = leerTablaDom({ raiz });
  const n = (rol: string) => entradas.find((e) => e.info.role === rol)?.info.n;
  const boton = n("AXButton"), campo = n("AXTextField"), r = raiz.querySelector(LISTA)?.getBoundingClientRect();
  if (!boton || !campo || !r) return [];
  return modo === "guia" ? [`circle #${boton} "Aquí se publica"`] : [`scroll ${Math.round(r.left + r.width / 2)} ${Math.round(r.top + r.height / 2)} 0 60`, `press #${boton}`, `type #${campo} "hola"`];
}
/** El control real encerrado en `raiz`: lo de fuera se niega en la compuerta (también en ensayo) y el ejecutor no lo ve. */
export function crearPractica({ raiz, modo, guion, pausaMs = 700, tinta, alLinea, alApuntar, confirmar }: OpcionesPractica): ControlDirecto {
  const compuerta = crearCompuerta();
  const dentro = ({ orden: o }: AccionControl): boolean => {
    if (!o || o.verbo === "say" || o.verbo === "done") return !!o;
    const { el, table } = o.args as { el?: number; table?: string | null }, { tablas } = control.ejecutor.dom;
    if (el !== undefined) return raiz.contains(tablas.buscar(table ?? tablas.ultima ?? "", el)?.ref ?? null);
    if (o.verbo === "click" || o.verbo === "double") return contiene(raiz.getBoundingClientRect(), o.args.x, o.args.y);
    const lista = raiz.querySelector(LISTA); // en otro punto se movería la ventana que contiene el escenario
    return o.verbo === "scroll" && !!lista && lista.scrollHeight > lista.clientHeight && contiene(lista.getBoundingClientRect(), o.args.x, o.args.y);
  };
  const control: ControlDirecto = crearControlDirecto({
    modo, confirmar, planificador: crearPlanificadorFalso([guion, ["done"]]),
    decisor: async (accion) => {
      alApuntar?.(dentro(accion) ? objetivoDeLinea(accion.orden?.raw ?? "") : null);
      if (pausaMs) await new Promise((r) => setTimeout(r, pausaMs)); // tiempo para ver adónde va
      return { esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 };
    },
    compuerta: async (a, ctx) => dentro(a) ? compuerta.evaluar(a, ctx) : { ejecutar: false, modo, requiereConfirmacion: false, motivo: FUERA, veredicto: "denegar", enVivoSeria: "denegar" },
    observar: () => {
      const { dom, lineas, gramatica } = control.ejecutor.publicarTabla({ raiz });
      return { ...dom.cuadro, app: APP_STARSEED, elementos: lineas, tabla: gramatica, infos: dom.entradas.map((e) => e.info), foco: focoDom(raiz).info, firma: lineas.join("\n") };
    },
    puertos: { mausbot: { puedeActuar: () => ({ ok: true }), anunciarAccion: () => {} }, dom: {
      // El elemento más interior del escenario bajo el punto; fuera de él, nada.
      elementoEn: (x, y) => [raiz, ...Array.from(raiz.querySelectorAll("*"))].reverse().find((e) => contiene(raiz.getBoundingClientRect(), x, y) && contiene(e.getBoundingClientRect(), x, y)) ?? null,
      resaltar: () => {}, ...(tinta ? { tinta: { aplicar: (o) => tinta.aplicar(o) } } : {}),
    } },
    alEvento: (e) => { if (e.tipo === "linea" && e.linea.linea !== "done") alLinea?.(e.linea); },
  });
  return control;
}
const FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300";
const BOTON = `inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-white/30 px-3 text-sm text-white transition-colors duration-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none ${FOCO}`;
const ORDENES = ["baja", "pulsa Publicar", "escribe hola"], EJEMPLOS = ["Semillas", "Riego", "Huerto", "Cosecha", "Compost", "Energía"];
const VEREDICTO: Partial<Record<LineaPlan["veredicto"], string>> = { permitir: "lo haría", confirmar: "te preguntaría", denegar: "no se hace" };
const FINAL: Record<ModoPractica, string> = { ensayo: "Ensayo terminado: no ha cambiado nada. Ahora puedes dejar que actúe en el escenario.", guia: "Lo señala con tinta y no lo toca.", conducir: "Hecho, solo dentro del escenario. No se ha publicado nada de verdad." };
const LIMPIO = { texto: "", publicado: false, corriendo: false, mensaje: "", pregunta: null as ((si: boolean) => void) | null, lineas: [] as LineaPlan[], objetivo: null as RectViewport | null, tinta: null as ReturnType<typeof crearTinta> | null };
/** En su propia ventana (dentro de un panel del control directo nada es objetivo) y con alto fijo: si creciera, el escenario se movería y la orden caducaría. */
export function EscenarioPractica({ pausaMs }: { pausaMs?: number }) {
  const raiz = useRef<HTMLDivElement>(null), parar = useRef(() => {});
  const [s, setS] = useState(LIMPIO), [ensayado, setEnsayado] = useState(false);
  const poner = (p: Partial<typeof LIMPIO>) => setS((a) => ({ ...a, ...p }));
  useEffect(() => () => parar.current(), []);
  const correr = async (modo: ModoPractica) => {
    setS({ ...LIMPIO, corriendo: true });
    raiz.current?.focus({ preventScroll: true }); raiz.current?.scrollIntoView?.({ block: "nearest" });
    await new Promise((r) => setTimeout(r, 0)); // el escenario ya está limpio y a la vista
    if (!raiz.current) return;
    const guion = guionPractica(raiz.current, modo), tinta = modo === "guia" ? crearTinta(raiz.current) : undefined, lineas: LineaPlan[] = [];
    if (!guion.length) return setS({ ...LIMPIO, mensaje: "El escenario no se ve entero. Desplázate hasta él y prueba otra vez." });
    let contestar = (_si: boolean) => {};
    const control = crearPractica({ raiz: raiz.current, modo, guion, pausaMs, tinta, alApuntar: (objetivo) => poner({ objetivo }), alLinea: (l) => { lineas.push(l); poner({ lineas: [...lineas] }); },
      confirmar: () => new Promise((r) => { contestar = (si) => { poner({ pregunta: null }); r(si); }; poner({ pregunta: contestar }); }) });
    parar.current = () => { control.detener(); contestar(false); }; // también al cerrar: nada queda esperando
    poner({ tinta: tinta ?? null });
    const r = await control.ejecutar("Práctica: baja, pulsa Publicar y escribe hola");
    if (!raiz.current) return;
    const bien = r.final === "done" && (modo === "ensayo" || lineas.every((l) => l.ejecutada));
    if (bien && modo === "ensayo") setEnsayado(true);
    poner({ corriendo: false, mensaje: bien ? FINAL[modo] : r.final === "done" ? "Alguna orden no se hizo: mira la lista." : r.mensaje });
  };
  const boton = (texto: string, hacer: () => void, apagado = false) => <button type="button" className={BOTON} disabled={apagado} onClick={hacer}>{texto}</button>;
  return <Dialog onOpenChange={(abierta) => { if (!abierta) { parar.current(); setS(LIMPIO); } }}>
    <DialogTrigger className={BOTON}>Abrir la práctica</DialogTrigger>
    <DialogContent className="h-[40rem]">
      <DialogTitle className="pr-12">Práctica</DialogTitle>
      <DialogDescription className="mt-2">Una ventana dibujada con tres órdenes ya escritas. No usa ningún modelo ni la red y no toca nada de fuera.</DialogDescription>
      <div className="mt-3 min-w-0 space-y-3 break-words rounded-2xl bg-zinc-950/80 p-3 text-sm text-white">
        <div ref={raiz} tabIndex={-1} role="group" aria-label="Escenario de práctica" className={`max-w-[14rem] space-y-3 rounded-2xl border border-white/25 bg-white/5 p-3 ${FOCO}`}>
          <ul data-practica-lista="" tabIndex={0} aria-label="Lista de ejemplo" style={{ overflowY: "auto" }} className={`h-20 overscroll-contain rounded-xl border border-white/15 px-3 ${FOCO}`}>{EJEMPLOS.map((t) => <li key={t} className="py-1.5">{t}</li>)}</ul>
          <label className="block">Mensaje<input value={s.texto} onChange={(e) => poner({ texto: e.target.value })} autoComplete="off" className={`mt-1 block min-h-[44px] w-full rounded-xl border border-white/30 bg-black/40 px-3 text-base text-white ${FOCO}`} /></label>
          {boton("Publicar", () => poner({ publicado: true }))}<p role="status" className="min-h-[1.25rem]">{s.publicado && "Publicado (de mentira)"}</p>
        </div>
        {s.pregunta && <p role="alert">Astraura te pregunta: ¿pulso «Publicar»?</p>}
        <div className="flex flex-wrap gap-2">
          {s.pregunta && <>{boton("Aceptar", () => s.pregunta?.(true))}{boton("No", () => s.pregunta?.(false))}</>}
          {s.corriendo ? boton("Parar", () => parar.current()) : <>{boton("1. Ensayar", () => void correr("ensayo"))}{boton("2. Actuar en el escenario", () => void correr("conducir"), !ensayado)}{boton("Señalar con tinta", () => void correr("guia"))}</>}
        </div>
        {s.lineas.length > 0 && !s.tinta && <ol aria-label="Lo que hace Astraura" className="space-y-1">{s.lineas.map((l, i) => <li key={l.indice}>«{ORDENES[i]}»: <b>{l.ejecutada ? "hecho" : l.codigo ? "no salió" : VEREDICTO[l.veredicto] ?? "omitida"}</b> <code className="text-white/70">{l.linea}</code></li>)}</ol>}
        <p role="status">{s.mensaje}</p>
      </div>
      {(s.tinta || s.objetivo) && createPortal(<div className="pointer-events-none fixed inset-0 z-[130] overflow-hidden">{s.tinta ? <CapaTinta tinta={s.tinta} /> : <Companero estado={s.pregunta ? "esperando" : s.corriendo ? "apuntando" : "hecho"} objetivo={s.objetivo} color="#39FF14" neurona="aquí" dicho={null} activo={false} onParar={() => {}} />}</div>, document.body)}
    </DialogContent>
  </Dialog>;
}
