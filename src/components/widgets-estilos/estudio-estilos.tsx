"use client";
/**
 * Estudio de estilos (EST1222B): elegir, personalizar, crear con Astraura, instalar y compartir estilos de widget.
 *
 * Se prueba sobre el widget REAL (contexto `EstiloEnPrueba`) y nada se guarda hasta que la persona aplica o guarda.
 * Lo que llega de fuera (Astraura, archivo, Librería) entra por `leerPaqueteEstilo`/`leerRespuestaEstilos`, que solo
 * aceptan el vocabulario cerrado de `modelo.ts`.
 */
import * as React from "react";
import dynamic from "next/dynamic";
import { Check, Copy, Download, Library, Loader2, RotateCcw, Share2, SlidersHorizontal, Sparkles, Trash2, Upload, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import { PublishDialog } from "@/components/library/finder/publish-dialog";
import { abrirGuia } from "@/lib/onboarding/guia-acceso";
import { readLibrarySnapshot, useMyLibraryDestinations, type SavedItem } from "@/lib/library/entity-library";
import type { DashboardWidget } from "@/components/dashboard/dashboard-types";
import { getManifest } from "@/components/dashboard/widget-manifest";
import { acentoDeTipo } from "@/components/widgets-libres/acentos-categoria";
import { adoptarEstilo, borrarEstiloPropio, buscarEstilo, guardarEstiloPropio, useEstilosPropios } from "@/lib/widgets/estilos/almacen";
import type { AlcanceEstilo } from "@/lib/widgets/estilos/aplicar";
import { CATEGORIA_ESTILOS, guardarEnBiblioteca, listarBiblioteca, listarLibreria, type ElementoEstilo } from "@/lib/widgets/estilos/biblioteca";
import { CATALOGO_ESTILOS, CLAVE_DISENO_WIDGET, DISENOS_POR_TIPO, disenoInterior, estilosParaTipo, NOMBRE_FAMILIA } from "@/lib/widgets/estilos/catalogo";
import { MAX_DESCRIPCION_ESTILO, pedirEstilos, variarEstilo } from "@/lib/widgets/estilos/ia";
import { FAMILIAS_ESTILO, PREFIJO_PROPIO, type EstiloWidget, type FamiliaEstilo } from "@/lib/widgets/estilos/modelo";
import { empaquetarEstilo, leerPaqueteEstilo, MAX_ESTILO_CARACTERES, nombreArchivoEstilo } from "@/lib/widgets/estilos/paquete";
import { EstiloEnPrueba } from "./contexto-estilo";
import { EditorEstilo } from "./editor-estilo";
import { TarjetaEstilo } from "./muestra-estilo";
import { useAplicarEstilo, type CambiarAjustes } from "./use-aplicar-estilo";

const WidgetReal = dynamic(() => import("@/components/dashboard/widget-registry").then((m) => m.WidgetRegistry), { ssr: false });

const REJILLA = "grid gap-2.5 [grid-template-columns:repeat(auto-fill,minmax(150px,1fr))]";
const BOTON = "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-[13px] font-medium text-white outline-none transition-colors duration-200 hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white/80 disabled:cursor-default disabled:opacity-50";
const PRINCIPAL = "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2 text-[13px] font-semibold text-slate-950 outline-none transition-opacity duration-200 hover:opacity-90 focus-visible:ring-2 focus-visible:ring-white/80 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950 disabled:cursor-default disabled:opacity-50";

export type SeccionEstudio = "catalogo" | "editar" | "astraura" | "libreria";

export interface EstudioEstilosProps {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  widget: DashboardWidget;
  /** Sin él (Apariencia del tablero) no se puede elegir «este widget». */
  onAjustes?: CambiarAjustes;
  onAjustesTodos?: (patch: Record<string, unknown>, soloTipo?: string) => void;
  seccion?: SeccionEstudio;
}

function descargar(texto: string, nombre: string) {
  const url = URL.createObjectURL(new Blob([texto], { type: "application/json" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: nombre });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Aviso({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl bg-white/[.05] px-4 py-5 text-center text-[13px] text-white/70">{children}</p>;
}

export function EstudioEstilos({ open, onOpenChange, widget, onAjustes, onAjustesTodos, seccion = "catalogo" }: EstudioEstilosProps) {
  const tipo = widget.widget_type as string;
  const nombreTipo = getManifest(widget.widget_type)?.label ?? "este tipo";
  const { acento } = acentoDeTipo(tipo);
  const propios = useEstilosPropios();
  const { actual, aplicar } = useAplicarEstilo({ tipo, ajustes: widget.settings, onAjustes, onAjustesTodos });

  const [pestana, setPestana] = React.useState<SeccionEstudio>(seccion);
  const [elegido, setElegido] = React.useState<EstiloWidget | null>(() => buscarEstilo(actual, propios));
  const [original, setOriginal] = React.useState<EstiloWidget | null>(elegido);
  const [diseno, setDiseno] = React.useState<string>(() => (widget.settings?.[CLAVE_DISENO_WIDGET] as string) ?? "");
  const [alcance, setAlcance] = React.useState<AlcanceEstilo>(onAjustes ? "este" : "todos");
  const [familia, setFamilia] = React.useState<FamiliaEstilo | "todas">("todas");
  const elegir = (e: EstiloWidget | null) => { setElegido(e); setOriginal(e); };

  // ── Astraura ──
  const [descripcion, setDescripcion] = React.useState("");
  const [desdeActual, setDesdeActual] = React.useState(false);
  const [pidiendo, setPidiendo] = React.useState<string | null>(null);
  const [propuestas, setPropuestas] = React.useState<EstiloWidget[]>([]);
  const [notaIA, setNotaIA] = React.useState<string | null>(null);
  const semilla = React.useRef(0);
  const cancelar = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => cancelar.current?.abort(), []);

  const pedir = async () => {
    cancelar.current = new AbortController();
    setPidiendo("Buscando una IA lista…");
    setNotaIA(null);
    const r = await pedirEstilos({ descripcion, tipo, nombreTipo, base: desdeActual ? elegido : null }, { signal: cancelar.current.signal, onEstado: setPidiendo });
    setPidiendo(null);
    if (!r.ok) { setNotaIA(r.motivo); return; }
    setPropuestas(r.estilos);
    setNotaIA(r.via ? `Hechos con ${r.via}` : null);
    elegir(r.estilos[0]);
  };
  const variar = () => {
    const v = variarEstilo(elegido ?? CATALOGO_ESTILOS[semilla.current % CATALOGO_ESTILOS.length], semilla.current++);
    setPropuestas(v);
    setNotaIA(null);
    elegir(v[0]);
  };

  // ── Biblioteca y Librería ──
  const { destinations } = useMyLibraryDestinations();
  const yo = destinations[0]?.ref;
  const [mios, setMios] = React.useState<ElementoEstilo[] | null>(null);
  const [publicos, setPublicos] = React.useState<ElementoEstilo[] | null>(null);
  const [errorLibreria, setErrorLibreria] = React.useState<string | null>(null);
  const [publicando, setPublicando] = React.useState<SavedItem | null>(null);
  const [ocupado, setOcupado] = React.useState(false);
  const recargar = React.useCallback(() => {
    setErrorLibreria(null);
    listarLibreria().then((l) => setPublicos(l.elementos)).catch(() => { setPublicos([]); setErrorLibreria("La Librería no responde ahora mismo. Prueba en un momento."); });
    if (yo) listarBiblioteca(yo).then((l) => setMios(l.elementos)).catch(() => setMios([]));
    else setMios([]);
  }, [yo]);
  React.useEffect(() => { if (open && pestana === "libreria") recargar(); }, [open, pestana, recargar]);

  const archivo = React.useRef<HTMLInputElement>(null);
  const instalarArchivo = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > MAX_ESTILO_CARACTERES * 2) { toast.error("Ese archivo es demasiado grande para ser un estilo."); return; }
    const l = leerPaqueteEstilo(await f.text());
    if (!l.ok) { toast.error(l.motivo); return; }
    const g = adoptarEstilo(l.estilo);
    if (!g.ok) { toast.error(g.motivo); return; }
    elegir(g.estilo);
    toast.success(`«${g.estilo.nombre}» instalado`, { description: "Está en «Tus estilos», dentro de Elegir." });
  };

  // ── Acciones sobre el elegido ──
  const esPropio = !!elegido && propios.some((e) => e.id === elegido.id);
  const nombrado = elegido ? { ...elegido, nombre: elegido.nombre.trim() || "Mi estilo" } : null;

  const aplicarElegido = () => {
    let id: string | null = null;
    if (nombrado) {
      const g = esPropio ? guardarEstiloPropio(nombrado) : adoptarEstilo(nombrado);
      if (!g.ok) { toast.error(g.motivo); return; }
      id = g.estilo.id;
      elegir(g.estilo);
    }
    if (alcance === "este" && onAjustes) {
      // Un solo parche: dos escrituras seguidas partirían de la misma copia de los ajustes.
      onAjustes({ estiloId: id ?? "siempre", ...(DISENOS_POR_TIPO[tipo] ? { [CLAVE_DISENO_WIDGET]: diseno || undefined } : {}) });
    } else aplicar(id, alcance);
    toast.success(id ? `«${nombrado!.nombre}» aplicado` : "Diseño de siempre aplicado", {
      description: alcance === "este" ? "Solo en este widget." : alcance === "tipo" ? `En todos los widgets «${nombreTipo}».` : "En todo el tablero.",
    });
    onOpenChange(false);
  };
  const guardarCopia = () => {
    if (!nombrado) return;
    const g = guardarEstiloPropio({ ...nombrado, id: "copia", nombre: CATALOGO_ESTILOS.some((e) => e.nombre === nombrado.nombre) || esPropio ? `${nombrado.nombre} (copia)`.slice(0, 40) : nombrado.nombre });
    if (!g.ok) { toast.error(g.motivo); return; }
    elegir(g.estilo);
    toast.success(`«${g.estilo.nombre}» guardado en tus estilos`);
  };
  const aBiblioteca = async (): Promise<SavedItem | null> => {
    if (!nombrado) return null;
    if (!yo) { toast.error("Inicia sesión para guardar en tu Biblioteca.", { action: { label: "Conoce StarSeed", onClick: () => abrirGuia({ desde: "aviso" }) } }); return null; }
    setOcupado(true);
    try {
      const r = await guardarEnBiblioteca(yo, nombrado);
      if (!r.ok) { toast.error(r.motivo); return null; }
      recargar();
      return r.item;
    } finally { setOcupado(false); }
  };

  const catalogo = estilosParaTipo(tipo).filter((e) => familia === "todas" || e.familia === familia);
  const suyos = catalogo.filter((e) => e.disenos[tipo]);
  const resto = catalogo.filter((e) => !e.disenos[tipo]);
  const disenos = DISENOS_POR_TIPO[tipo];
  const sugerido = disenoInterior(tipo, null, elegido);
  const enPrueba = React.useMemo(() => ({ ...widget, id: `${widget.id}-prueba`, settings: { ...widget.settings, [CLAVE_DISENO_WIDGET]: diseno || undefined, ...(elegido ? {} : { estiloId: "siempre" }) } }) as DashboardWidget, [widget, diseno, elegido]);
  const rejilla = (lista: EstiloWidget[]) => (
    <div className={REJILLA}>{lista.map((e) => <TarjetaEstilo key={e.id} estilo={e} tipo={tipo} activo={elegido?.id === e.id} onElegir={() => elegir(e)} />)}</div>
  );
  const alcances: { id: AlcanceEstilo; texto: string }[] = [
    ...(onAjustes ? [{ id: "este" as const, texto: "Este widget" }, { id: "tipo" as const, texto: `Todos los de «${nombreTipo}»` }] : []),
    { id: "todos", texto: "Todo el tablero" },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex h-[min(88dvh,860px)] w-[min(96vw,1120px)] max-w-none flex-col gap-0 md:w-[min(96vw,1120px)] overflow-hidden rounded-2xl border border-white/10 bg-slate-950 p-0 text-white sm:max-w-none">
          {/* DialogContent mete a los hijos en una caja con scroll: esta columna la llena entera. */}
          <div className="flex h-full min-h-0 flex-col">
          <header className="shrink-0 px-5 pb-3 pt-4 pr-14">
            <DialogTitle className="text-[18px] font-semibold">Estilos de widget</DialogTitle>
            <DialogDescription className="text-[13px] text-white/60">{onAjustes ? `Pruébalos sobre tu widget «${nombreTipo}». Nada cambia hasta que apliques.` : "Pruébalos sobre un reloj. Nada cambia hasta que apliques."}</DialogDescription>
          </header>
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            {/* Vista previa y acciones */}
            <aside className="flex shrink-0 flex-col gap-3 border-white/10 px-5 pb-3 max-md:border-b md:w-[340px] md:overflow-y-auto md:border-r">
              <div className="h-[170px] rounded-2xl p-4 md:h-[260px]" style={{ background: "radial-gradient(90% 90% at 15% 10%, #2b3f8f, transparent 60%), radial-gradient(80% 80% at 95% 95%, #0f766e, transparent 60%), #141a35" }}>
                <EstiloEnPrueba.Provider value={elegido}>
                  {open && <WidgetReal widget={enPrueba} />}
                </EstiloEnPrueba.Provider>
              </div>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="truncate text-[15px] font-semibold">{elegido?.nombre || (elegido ? "Sin nombre" : "Diseño de siempre")}</span>
                {elegido?.caracter && <span className="text-[12.5px] text-white/60 max-md:hidden">{elegido.caracter}</span>}
              </div>
              {disenos && alcance === "este" && (
                <label className="flex items-center justify-between gap-3 text-[12.5px] text-white/75">Diseño interior
                  <select value={diseno} onChange={(e) => setDiseno(e.target.value)} className="min-w-0 cursor-pointer rounded-lg bg-white/10 px-2.5 py-1.5 text-[13px] text-white outline-none focus-visible:ring-2 focus-visible:ring-white/80 [&>option]:bg-slate-900">
                    <option value="">{sugerido ? `El del estilo (${disenos.find((d) => d.id === sugerido)?.nombre})` : "El del estilo"}</option>
                    <option value="siempre">El de siempre</option>
                    {disenos.map((d) => <option key={d.id} value={d.id}>{d.nombre}</option>)}
                  </select>
                </label>
              )}
              {alcances.length > 1 && (
                <div role="radiogroup" aria-label="Dónde se aplica" className="flex flex-wrap gap-1.5">
                  {alcances.map((a) => (
                    <button key={a.id} type="button" role="radio" aria-checked={alcance === a.id} onClick={() => setAlcance(a.id)}
                      className={cn("cursor-pointer rounded-full px-3 py-1.5 text-[12.5px] outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-white/80", alcance === a.id ? "bg-white/25 text-white" : "bg-white/[.07] text-white/70 hover:bg-white/15")}>{a.texto}</button>
                  ))}
                </div>
              )}
              <button type="button" className={PRINCIPAL} onClick={aplicarElegido}><Check aria-hidden className="size-4" />Aplicar</button>
              <div className="grid grid-cols-2 gap-2 max-md:hidden">
                <button type="button" className={BOTON} disabled={!elegido} onClick={() => setPestana("editar")}><SlidersHorizontal aria-hidden className="size-4" />Personalizar</button>
                <button type="button" className={BOTON} disabled={!elegido} onClick={guardarCopia}><Copy aria-hidden className="size-4" />Guardar copia</button>
                <button type="button" className={BOTON} disabled={!elegido || ocupado} onClick={async () => { const it = await aBiblioteca(); if (it) setPublicando(it); }}><Share2 aria-hidden className="size-4" />Compartir</button>
                <button type="button" className={BOTON} disabled={!nombrado} onClick={() => nombrado && descargar(empaquetarEstilo(nombrado), nombreArchivoEstilo(nombrado.nombre))}><Download aria-hidden className="size-4" />Exportar</button>
              </div>
            </aside>

            <Tabs value={pestana} onValueChange={(v) => setPestana(v as SeccionEstudio)} className="flex min-h-0 min-w-0 flex-1 flex-col">
              <TabsList className="mx-5 mt-2 flex h-auto shrink-0 justify-start gap-1 overflow-x-auto bg-transparent p-0 md:mt-0">
                {([["catalogo", "Elegir"], ["editar", "Personalizar"], ["astraura", "Crear con Astraura"], ["libreria", "Librería"]] as const).map(([v, t]) => (
                  <TabsTrigger key={v} value={v} className="cursor-pointer rounded-full px-3.5 py-1.5 text-[13px] text-white/70 data-[state=active]:bg-white/15 data-[state=active]:text-white">{t}</TabsTrigger>
                ))}
              </TabsList>
              <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6 pt-4">
                <TabsContent value="catalogo" className="mt-0 space-y-5">
                  <div role="radiogroup" aria-label="Familia" className="flex flex-wrap gap-1.5">
                    {(["todas", ...FAMILIAS_ESTILO.filter((f) => f !== "propios")] as const).map((f) => (
                      <button key={f} type="button" role="radio" aria-checked={familia === f} onClick={() => setFamilia(f)}
                        className={cn("cursor-pointer rounded-full px-3 py-1 text-[12.5px] outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-white/80", familia === f ? "bg-white text-slate-950" : "bg-white/[.07] text-white/75 hover:bg-white/15")}>
                        {f === "todas" ? "Todos" : NOMBRE_FAMILIA[f]}
                      </button>
                    ))}
                  </div>
                  <button type="button" aria-pressed={!elegido} onClick={() => elegir(null)} className={cn(BOTON, "w-full justify-start", !elegido && "shadow-[inset_0_0_0_2px_rgba(255,255,255,.85)]")}><RotateCcw aria-hidden className="size-4" />Diseño de siempre</button>
                  {propios.length > 0 && familia === "todas" && (
                    <section className="space-y-2.5">
                      <h3 className="text-[14px] font-semibold">Tus estilos</h3>
                      <div className={REJILLA}>
                        {propios.map((e) => (
                          <div key={e.id} className="relative">
                            <TarjetaEstilo estilo={e} tipo={tipo} activo={elegido?.id === e.id} onElegir={() => elegir(e)} />
                            <button type="button" aria-label={`Borrar ${e.nombre}`} title="Borrar"
                              onClick={() => { borrarEstiloPropio(e.id); if (elegido?.id === e.id) elegir(null); toast(`«${e.nombre}» borrado`, { action: { label: "Deshacer", onClick: () => { guardarEstiloPropio(e); } } }); }}
                              className="absolute bottom-1.5 right-1.5 grid size-7 cursor-pointer place-items-center rounded-full bg-slate-950/70 text-white/80 outline-none transition-colors duration-200 hover:bg-rose-600 hover:text-white focus-visible:ring-2 focus-visible:ring-white/80"><Trash2 aria-hidden className="size-3.5" /></button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                  {suyos.length > 0 && <section className="space-y-2.5"><h3 className="text-[14px] font-semibold">Pensados para «{nombreTipo}»</h3>{rejilla(suyos)}</section>}
                  <section className="space-y-2.5">{suyos.length > 0 && resto.length > 0 && <h3 className="text-[14px] font-semibold">Más estilos</h3>}{rejilla(resto)}</section>
                </TabsContent>

                <TabsContent value="editar" className="mt-0">
                  {elegido && original
                    ? <EditorEstilo estilo={elegido} original={original} acento={acento} onCambiar={setElegido} />
                    : <div className="space-y-3"><Aviso>Elige un estilo como punto de partida.</Aviso>{rejilla(CATALOGO_ESTILOS.slice(0, 8) as EstiloWidget[])}</div>}
                </TabsContent>

                <TabsContent value="astraura" className="mt-0 space-y-4">
                  <label className="block space-y-1.5 text-[13px] text-white/75">Describe el estilo que quieres
                    <textarea value={descripcion} maxLength={MAX_DESCRIPCION_ESTILO} onChange={(e) => setDescripcion(e.target.value)} rows={3} placeholder="Una noche de luciérnagas en el bosque, letra de cuaderno y bordes de hoja"
                      className="block w-full resize-y rounded-xl bg-white/10 px-3.5 py-2.5 text-[14px] text-white outline-none placeholder:text-white/40 focus-visible:ring-2 focus-visible:ring-white/80" />
                  </label>
                  {elegido && <label className="flex cursor-pointer items-center gap-2 text-[13px] text-white/75"><input type="checkbox" checked={desdeActual} onChange={(e) => setDesdeActual(e.target.checked)} className="size-4 cursor-pointer accent-white" />Partir de «{elegido.nombre}»</label>}
                  <div className="flex flex-wrap items-center gap-2">
                    {pidiendo
                      ? <button type="button" className={BOTON} onClick={() => cancelar.current?.abort()}><Loader2 aria-hidden className="size-4 animate-spin" />Cancelar</button>
                      : <button type="button" className={PRINCIPAL} disabled={descripcion.trim().length < 4} onClick={pedir}><Sparkles aria-hidden className="size-4" />Crear tres estilos</button>}
                    <button type="button" className={BOTON} disabled={!!pidiendo} onClick={variar} title="Tres versiones con otras luces, formas y texturas"><Wand2 aria-hidden className="size-4" />Variar sin IA</button>
                    <span role="status" className="text-[12.5px] text-white/65">{pidiendo}</span>
                  </div>
                  {notaIA && <p className="text-[13px] text-white/75">{notaIA}</p>}
                  {propuestas.length > 0 && rejilla(propuestas)}
                  <p className="text-[12px] text-white/50">Usa solo IA gratuita o local. Los estilos creados se guardan en los tuyos al aplicarlos o al guardar una copia.</p>
                </TabsContent>

                <TabsContent value="libreria" className="mt-0 space-y-6">
                  <div className="flex flex-wrap gap-2">
                    <input ref={archivo} type="file" accept=".json,application/json" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { void instalarArchivo(e.target.files?.[0]); e.target.value = ""; }} />
                    <button type="button" className={BOTON} onClick={() => archivo.current?.click()}><Upload aria-hidden className="size-4" />Instalar desde un archivo</button>
                    <button type="button" className={BOTON} disabled={!elegido || ocupado} onClick={async () => { if (await aBiblioteca()) toast.success("Guardado en tu Biblioteca"); }}><Library aria-hidden className="size-4" />Guardar en mi Biblioteca</button>
                    <button type="button" className={cn(BOTON, "md:hidden")} disabled={!elegido || ocupado} onClick={async () => { const it = await aBiblioteca(); if (it) setPublicando(it); }}><Share2 aria-hidden className="size-4" />Compartir</button>
                  </div>
                  <section className="space-y-2.5">
                    <h3 className="text-[14px] font-semibold">De la comunidad</h3>
                    {publicos === null ? <Aviso>Buscando en la Librería…</Aviso> : errorLibreria ? <Aviso>{errorLibreria}</Aviso> : publicos.length ? rejilla(publicos.map((x) => ({ ...x.estilo, id: `${PREFIJO_PROPIO}libreria-${x.id}` }))) : <Aviso>Todavía nadie ha publicado estilos de widget. Elige uno tuyo y pulsa «Compartir».</Aviso>}
                  </section>
                  <section className="space-y-2.5">
                    <h3 className="text-[14px] font-semibold">En tu Biblioteca</h3>
                    {!yo ? <AvisoSesion compacto texto="Inicia sesión para ver los estilos de tu Biblioteca." /> : mios === null ? <Aviso>Leyendo tu Biblioteca…</Aviso> : mios.length ? rejilla(mios.map((x) => ({ ...x.estilo, id: `${PREFIJO_PROPIO}biblioteca-${x.id}` }))) : <Aviso>Aún no has guardado estilos en tu Biblioteca.</Aviso>}
                  </section>
                </TabsContent>
              </div>
            </Tabs>
          </div>
          </div>
        </DialogContent>
      </Dialog>
      {publicando && yo && (
        <PublishDialog mode="item" item={publicando} open onOpenChange={(v) => { if (!v) { setPublicando(null); recargar(); } }} entityRef={yo} doc={readLibrarySnapshot(yo)} defaultCategory={CATEGORIA_ESTILOS} />
      )}
    </>
  );
}
