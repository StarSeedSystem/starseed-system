"use client";
/** Ajustes completos del salvapantallas (SAL1224), en Cuenta › Personalización. Todo se ve al momento en la vista previa. */
import { useId, useMemo, useRef, useState, type ReactNode } from "react";
import {
    AppWindow, ArrowDown, ArrowUp, Check, Clapperboard, FileCode2, ImageIcon, Images, LayoutGrid, Play, Plus, Sparkles, Trash2, Upload, X,
    type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { APP_CATALOG } from "@/components/dashboard/apps/app-catalog";
import { getWidgetCatalog, widgetLabel } from "@/components/desktop/desktop-widget-host";
import { cambiarDiseno, cambiarTiempos, usarDisenoPropio, useSalva, verSalvapantallas } from "@/lib/salvapantallas/almacen";
import { guardarArchivo } from "@/lib/salvapantallas/archivos";
import {
    enlaceSeguro, ESCENAS, ESTILOS_RELOJ, LISTOS, MAX_FOTOS, MAX_WIDGETS, mezclarDiseno, PALETAS, POSICIONES, TIPOS,
    type DisenoSalva, type FechaReloj, type LetraReloj, type MedioSalva, type TipoSalva,
} from "@/lib/salvapantallas/config";
import { avisoTiempos } from "@/lib/salvapantallas/inactividad";
import { cn } from "@/lib/utils";
import { ContenidoSalva } from "./contenido-salva";
import { SelectorMinutos } from "./selector-minutos";

const ICONOS: Record<TipoSalva, LucideIcon> = { fondo: ImageIcon, animacion: Sparkles, video: Clapperboard, fotos: Images, widgets: LayoutGrid, app: AppWindow, programa: FileCode2 };
const LETRAS: { id: LetraReloj; nombre: string }[] = [{ id: "titulares", nombre: "Titulares" }, { id: "cuerpo", nombre: "Sencilla" }, { id: "codigo", nombre: "Código" }, { id: "serif", nombre: "Clásica" }];
const FECHAS: { id: FechaReloj; nombre: string }[] = [{ id: "larga", nombre: "Completa" }, { id: "corta", nombre: "Corta" }, { id: "ninguna", nombre: "Sin fecha" }];
const COLORES_RELOJ = ["#ffffff", "#00f0ff", "#39ff14", "#ffbf00", "#ff2bd6", "#a78bfa"];
const porciento = (v: number) => `${Math.round(v * 100)} %`;

/* ── Piezas ── */

function Bloque({ titulo, frase, children }: { titulo: string; frase?: string; children: ReactNode }) {
    const id = useId();
    return (
        <section aria-labelledby={id} className="space-y-3 border-t border-border/50 pt-4">
            <div>
                <h4 id={id} className="text-sm font-semibold">{titulo}</h4>
                {frase && <p className="mt-0.5 max-w-prose text-xs text-muted-foreground">{frase}</p>}
            </div>
            {children}
        </section>
    );
}

function Nivel({ nombre, valor, min, max, paso, lectura, onCambio }: { nombre: string; valor: number; min: number; max: number; paso: number; lectura: string; onCambio: (v: number) => void }) {
    const id = useId();
    return (
        <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
                <span id={id} className="font-semibold">{nombre}</span>
                <span className="font-mono tabular-nums text-muted-foreground">{lectura}</span>
            </div>
            <Slider aria-labelledby={id} className="cursor-pointer py-1.5" min={min} max={max} step={paso} value={[valor]} onValueChange={([v]) => onCambio(v)} />
        </div>
    );
}

function Interruptor({ nombre, frase, valor, onCambio }: { nombre: string; frase?: string; valor: boolean; onCambio: (v: boolean) => void }) {
    return (
        <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-xs">
            <span><span className="font-semibold">{nombre}</span>{frase && <span className="mt-0.5 block text-muted-foreground">{frase}</span>}</span>
            <Switch checked={valor} onCheckedChange={onCambio} />
        </label>
    );
}

function Fichas<T extends string>({ nombre, valor, opciones, onCambio }: { nombre: string; valor: T; opciones: readonly { id: T; nombre: string }[]; onCambio: (v: T) => void }) {
    const id = useId();
    return (
        <div className="space-y-2">
            <span id={id} className="block text-xs font-semibold">{nombre}</span>
            <div role="group" aria-labelledby={id} className="flex flex-wrap gap-2">
                {opciones.map((o) => (
                    <button key={o.id} type="button" aria-pressed={o.id === valor} onClick={() => onCambio(o.id)}
                        className={cn("min-h-11 cursor-pointer rounded-xl border px-3 text-xs transition-colors duration-200", o.id === valor ? "border-primary/60 bg-primary/15 font-semibold" : "border-border/60 bg-card/40 hover:bg-card/70")}>
                        {o.nombre}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Enlace que solo se guarda si se puede abrir. */
function CampoEnlace({ etiqueta, ejemplo, inicial = "", boton, onListo }: { etiqueta: string; ejemplo: string; inicial?: string; boton: string; onListo: (url: string) => void }) {
    const id = useId();
    const [texto, setTexto] = useState(inicial);
    const [mal, setMal] = useState(false);
    return (
        <form className="space-y-1.5" onSubmit={(e) => { e.preventDefault(); const u = enlaceSeguro(texto); setMal(!u); if (u) { onListo(u); setTexto(inicial ? u : ""); } }}>
            <label htmlFor={id} className="text-xs font-semibold">{etiqueta}</label>
            <div className="flex gap-2">
                <Input id={id} inputMode="url" value={texto} placeholder={ejemplo} aria-invalid={mal} onChange={(e) => { setTexto(e.target.value); setMal(false); }} className="min-h-11 min-w-0" />
                <Button type="submit" variant="outline" className="min-h-11 shrink-0 cursor-pointer" disabled={!texto.trim()}>{boton}</Button>
            </div>
            {mal && <p role="alert" className="text-xs text-amber-300">Escribe un enlace completo que empiece con https://</p>}
        </form>
    );
}

function BotonArchivo({ texto, acepta, varios, onListo }: { texto: string; acepta: string; varios?: boolean; onListo: (m: MedioSalva[]) => void }) {
    const ref = useRef<HTMLInputElement>(null);
    const [ocupado, setOcupado] = useState(false);
    const [error, setError] = useState("");
    const elegir = async (lista: FileList | null) => {
        if (!lista?.length) return;
        setOcupado(true);
        setError("");
        const listos: MedioSalva[] = [];
        try {
            for (const f of Array.from(lista).slice(0, varios ? MAX_FOTOS : 1)) listos.push(await guardarArchivo(f));
        } catch (e) {
            setError(e instanceof Error ? e.message : "No se pudo guardar.");
        }
        if (listos.length) onListo(listos);
        setOcupado(false);
        if (ref.current) ref.current.value = "";
    };
    return (
        <div>
            <input ref={ref} type="file" hidden accept={acepta} multiple={varios} onChange={(e) => void elegir(e.target.files)} aria-label={texto} />
            <Button type="button" variant="outline" className="min-h-11 cursor-pointer" disabled={ocupado} onClick={() => ref.current?.click()}>
                <Upload className="h-4 w-4" aria-hidden /> {ocupado ? "Guardando…" : texto}
            </Button>
            {error && <p role="alert" className="mt-1.5 text-xs text-amber-300">{error}</p>}
        </div>
    );
}

function Elegido({ medio, onQuitar }: { medio: MedioSalva | null; onQuitar: () => void }) {
    if (!medio) return null;
    return (
        <p className="flex min-h-11 items-center gap-2 rounded-xl border border-border/60 bg-card/40 pl-3 text-xs">
            <Check className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden />
            <span className="min-w-0 flex-1 truncate">{medio.nombre}</span>
            <button type="button" onClick={onQuitar} aria-label={`Quitar ${medio.nombre}`} className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center text-muted-foreground transition-colors duration-200 hover:text-foreground"><X className="h-4 w-4" aria-hidden /></button>
        </p>
    );
}

const EN_ESTE_APARATO = "Los archivos se guardan solo en este aparato; no se suben a ningún sitio.";
const enlace = (valor: string): MedioSalva => ({ clase: "enlace", valor, nombre: new URL(valor).hostname.replace(/^www\./, "") });

/* ── Opciones de cada tipo ── */

function OpcionesAnimacion({ a }: { a: DisenoSalva["animacion"] }) {
    const cambiar = (animacion: Partial<DisenoSalva["animacion"]>) => cambiarDiseno({ animacion });
    return (
        <div className="space-y-4">
            <Fichas nombre="Escena" valor={a.escena} opciones={ESCENAS} onCambio={(escena) => cambiar({ escena })} />
            <div className="space-y-2">
                <span className="block text-xs font-semibold">Colores</span>
                <div className="flex flex-wrap gap-2">
                    {PALETAS.map((p) => {
                        const puesta = p.colores.join() === a.colores.join();
                        return (
                            <button key={p.nombre} type="button" aria-pressed={puesta} onClick={() => cambiar({ colores: p.colores })}
                                className={cn("flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 text-xs transition-colors duration-200", puesta ? "border-primary/60 bg-primary/15 font-semibold" : "border-border/60 bg-card/40 hover:bg-card/70")}>
                                <span aria-hidden className="flex -space-x-1">{p.colores.map((c) => <span key={c} className="h-4 w-4 rounded-full border border-black/40" style={{ background: c }} />)}</span>
                                {p.nombre}
                            </button>
                        );
                    })}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {a.colores.map((c, i) => (
                        <input key={i} type="color" value={c} aria-label={`Color ${i + 1}`} onChange={(e) => cambiar({ colores: a.colores.map((x, j) => (j === i ? e.target.value : x)) })}
                            className="h-11 w-11 cursor-pointer rounded-xl border border-border/60 bg-transparent p-1" />
                    ))}
                    {a.colores.length < 6 && <Button type="button" variant="outline" className="h-11 w-11 cursor-pointer p-0" aria-label="Añadir un color" onClick={() => cambiar({ colores: [...a.colores, "#ffffff"] })}><Plus className="h-4 w-4" aria-hidden /></Button>}
                    {a.colores.length > 1 && <Button type="button" variant="ghost" className="min-h-11 cursor-pointer text-xs" onClick={() => cambiar({ colores: a.colores.slice(0, -1) })}>Quitar el último</Button>}
                </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Nivel nombre="Velocidad" valor={a.velocidad} min={0.2} max={2.5} paso={0.1} lectura={`${a.velocidad.toFixed(1)}×`} onCambio={(velocidad) => cambiar({ velocidad })} />
                <Nivel nombre="Cantidad" valor={a.cantidad} min={0.3} max={2} paso={0.1} lectura={`${a.cantidad.toFixed(1)}×`} onCambio={(cantidad) => cambiar({ cantidad })} />
            </div>
            <Nivel nombre="Cambiar de escena sola" valor={a.alternarMin} min={0} max={60} paso={1} lectura={a.alternarMin ? `cada ${a.alternarMin} min` : "no"} onCambio={(alternarMin) => cambiar({ alternarMin })} />
        </div>
    );
}

function OpcionesVideo({ v }: { v: DisenoSalva["video"] }) {
    const cambiar = (video: Partial<DisenoSalva["video"]>) => cambiarDiseno({ video });
    return (
        <div className="space-y-4">
            <Elegido medio={v.medio} onQuitar={() => cambiar({ medio: null })} />
            <BotonArchivo texto="Elegir un video" acepta="video/*" onListo={([medio]) => cambiar({ medio })} />
            <CampoEnlace etiqueta="O pega un enlace de YouTube o de un video" ejemplo="https://…" boton="Usar" onListo={(u) => cambiar({ medio: enlace(u) })} />
            <p className="text-xs text-muted-foreground">{EN_ESTE_APARATO} Los enlaces necesitan internet.</p>
            <Fichas nombre="Tamaño" valor={v.ajuste} opciones={[{ id: "llenar", nombre: "Llenar la pantalla" }, { id: "completo", nombre: "Ver entero" }]} onCambio={(ajuste) => cambiar({ ajuste })} />
            <Interruptor nombre="Con sonido" frase="Algunos navegadores lo silencian hasta que tocas la pantalla." valor={v.sonido} onCambio={(sonido) => cambiar({ sonido })} />
        </div>
    );
}

function OpcionesFotos({ f }: { f: DisenoSalva["fotos"] }) {
    const cambiar = (fotos: Partial<DisenoSalva["fotos"]>) => cambiarDiseno({ fotos });
    const sumar = (m: MedioSalva[]) => cambiar({ medios: [...f.medios, ...m].slice(0, MAX_FOTOS) });
    return (
        <div className="space-y-4">
            {f.medios.length > 0 && (
                <ul className="max-h-60 space-y-1.5 overflow-y-auto" aria-label="Fotos elegidas">
                    {f.medios.map((m, i) => <li key={`${m.valor}-${i}`}><Elegido medio={m} onQuitar={() => cambiar({ medios: f.medios.filter((_, j) => j !== i) })} /></li>)}
                </ul>
            )}
            <BotonArchivo texto="Añadir fotos" acepta="image/*" varios onListo={sumar} />
            <CampoEnlace etiqueta="O pega el enlace de una imagen" ejemplo="https://…" boton="Añadir" onListo={(u) => sumar([enlace(u)])} />
            <p className="text-xs text-muted-foreground">Hasta {MAX_FOTOS} fotos. {EN_ESTE_APARATO}</p>
            <Nivel nombre="Tiempo de cada foto" valor={f.segundos} min={4} max={120} paso={1} lectura={`${f.segundos} s`} onCambio={(segundos) => cambiar({ segundos })} />
            <Interruptor nombre="Movimiento suave" frase="Cada foto se acerca despacio." valor={f.movimiento} onCambio={(movimiento) => cambiar({ movimiento })} />
            <Interruptor nombre="En orden aleatorio" valor={f.mezclar} onCambio={(mezclar) => cambiar({ mezclar })} />
        </div>
    );
}

function OpcionesWidgets({ tipos }: { tipos: string[] }) {
    const catalogo = useMemo(getWidgetCatalog, []);
    const [busca, setBusca] = useState("");
    const cambiar = (t: string[]) => cambiarDiseno({ widgets: { tipos: t } });
    const mover = (i: number, a: number) => { const t = [...tipos]; [t[i], t[a]] = [t[a], t[i]]; cambiar(t); };
    const libres = catalogo.filter((w) => !tipos.includes(w.type) && w.label.toLowerCase().includes(busca.trim().toLowerCase()));
    const boton = "grid h-11 w-10 shrink-0 cursor-pointer place-items-center text-muted-foreground transition-colors duration-200 hover:text-foreground disabled:cursor-default disabled:opacity-30";
    return (
        <div className="space-y-3">
            <ol className="space-y-1.5" aria-label="Widgets elegidos">
                {tipos.map((t, i) => (
                    <li key={t} className="flex min-h-11 items-center rounded-xl border border-border/60 bg-card/40 pl-3 text-xs">
                        <span className="min-w-0 flex-1 truncate">{widgetLabel(t)}</span>
                        <button type="button" className={boton} disabled={i === 0} aria-label={`Subir ${widgetLabel(t)}`} onClick={() => mover(i, i - 1)}><ArrowUp className="h-4 w-4" aria-hidden /></button>
                        <button type="button" className={boton} disabled={i === tipos.length - 1} aria-label={`Bajar ${widgetLabel(t)}`} onClick={() => mover(i, i + 1)}><ArrowDown className="h-4 w-4" aria-hidden /></button>
                        <button type="button" className={boton} aria-label={`Quitar ${widgetLabel(t)}`} onClick={() => cambiar(tipos.filter((x) => x !== t))}><Trash2 className="h-4 w-4" aria-hidden /></button>
                    </li>
                ))}
            </ol>
            {tipos.length < MAX_WIDGETS ? (
                <>
                    <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar un widget" aria-label="Buscar un widget" className="min-h-11" />
                    <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
                        {libres.map((w) => (
                            <button key={w.type} type="button" onClick={() => cambiar([...tipos, w.type])} className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border/60 bg-card/40 px-3 text-xs transition-colors duration-200 hover:bg-card/70">
                                <Plus className="h-3.5 w-3.5" aria-hidden />{w.label}
                            </button>
                        ))}
                        {!libres.length && <p className="text-xs text-muted-foreground">No hay widgets con ese nombre.</p>}
                    </div>
                </>
            ) : <p className="text-xs text-muted-foreground">Ya tienes {MAX_WIDGETS}. Quita uno para poner otro.</p>}
            <p className="text-xs text-muted-foreground">Con la pantalla bloqueada no se muestran: se ve tu fondo con el reloj.</p>
        </div>
    );
}

const APPS = APP_CATALOG.filter((a) => a.status !== "soon" && (a.open.route || (a.open.href?.startsWith("https://") && a.open.embeddable !== false))).sort((a, b) => a.name.localeCompare(b.name));

function OpcionesApp({ app }: { app: DisenoSalva["app"] }) {
    const id = useId();
    return (
        <div className="space-y-4">
            <div className="space-y-1.5">
                <label htmlFor={id} className="text-xs font-semibold">App</label>
                <select id={id} value={app.id ?? ""} onChange={(e) => cambiarDiseno({ app: { id: e.target.value || null } })}
                    className="block min-h-11 w-full cursor-pointer rounded-xl border border-border/60 bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <option value="">Una página web (abajo)</option>
                    {APPS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
            </div>
            {!app.id && <CampoEnlace key={app.enlace} etiqueta="Página web" ejemplo="https://…" inicial={app.enlace} boton="Usar" onListo={(u) => cambiarDiseno({ app: { enlace: u } })} />}
            <p className="text-xs text-muted-foreground">Algunas páginas no permiten mostrarse dentro de otra y saldrán vacías. Pruébala con «Ver ahora».</p>
        </div>
    );
}

function OpcionesPrograma({ medio }: { medio: MedioSalva | null }) {
    return (
        <div className="space-y-3">
            <Elegido medio={medio} onQuitar={() => cambiarDiseno({ programa: { medio: null } })} />
            <BotonArchivo texto="Elegir un archivo HTML" acepta=".html,.htm,text/html" onListo={([m]) => cambiarDiseno({ programa: { medio: m } })} />
            <p className="text-xs text-muted-foreground">Un juego, una animación o cualquier programa en un solo archivo HTML. Corre aislado: no puede ver tu cuenta ni tus datos. {EN_ESTE_APARATO}</p>
        </div>
    );
}

/* ── Panel ── */

export default function AjustesSalvapantallas() {
    const { diseno: d, tiempos: t, propio } = useSalva();
    const reloj = (r: Partial<DisenoSalva["reloj"]>) => cambiarDiseno({ reloj: r });
    const ambiente = (a: Partial<DisenoSalva["ambiente"]>) => cambiarDiseno({ ambiente: a });
    const aviso = avisoTiempos(t);

    return (
        <div className="space-y-4" data-testid="ajustes-salvapantallas">
            <div className="flex flex-wrap items-center gap-3">
                <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 text-sm font-semibold">
                    <Switch checked={t.salvapantallas} onCheckedChange={(salvapantallas) => cambiarTiempos({ salvapantallas })} data-testid="ajuste-salvapantallas" />
                    {t.salvapantallas ? "Encendido" : "Apagado"}
                </label>
                <Button type="button" className="min-h-11 cursor-pointer" onClick={verSalvapantallas}><Play className="h-4 w-4" aria-hidden /> Ver ahora</Button>
            </div>

            <div role="img" aria-label="Vista previa del salvapantallas" className="relative mx-auto aspect-video w-full max-w-2xl overflow-hidden rounded-2xl border border-border/60 bg-black">
                <ContenidoSalva diseno={d} previa interactivo={false} />
            </div>
            {(d.tipo === "fondo" || d.tipo === "widgets") && <p className="text-center text-xs text-muted-foreground">Aquí el fondo es de muestra. Con «Ver ahora» se ve el tuyo.</p>}

            <div className="space-y-2">
                <span id="salva-listos" className="block text-xs font-semibold">Combinaciones listas</span>
                <div role="group" aria-labelledby="salva-listos" className="flex flex-wrap gap-2">
                    {LISTOS.map((l) => {
                        const puesta = JSON.stringify(mezclarDiseno(d, l.parche)) === JSON.stringify(d);
                        return <button key={l.id} type="button" aria-pressed={puesta} onClick={() => cambiarDiseno(l.parche)}
                            className={cn("min-h-11 cursor-pointer rounded-full border px-4 text-xs transition-colors duration-200", puesta ? "border-primary/60 bg-primary/15 font-semibold" : "border-border/60 bg-card/40 hover:bg-card/70")}>{l.nombre}</button>;
                    })}
                </div>
            </div>

            <Bloque titulo="Qué mostrar">
                <div role="group" aria-label="Qué mostrar" className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,9.5rem),1fr))] gap-2">
                    {TIPOS.map((x) => {
                        const Icono = ICONOS[x.id], puesto = d.tipo === x.id;
                        return (
                            <button key={x.id} type="button" aria-pressed={puesto} onClick={() => cambiarDiseno({ tipo: x.id })}
                                className={cn("flex min-w-0 cursor-pointer flex-col gap-1 rounded-xl border p-3 text-left transition-colors duration-200", puesto ? "border-primary/60 bg-primary/15" : "border-border/60 bg-card/40 hover:bg-card/70")}>
                                <span className="flex items-center gap-2 text-sm font-semibold"><Icono className="h-4 w-4 shrink-0 text-primary" aria-hidden />{x.nombre}</span>
                                <span className="text-[11px] leading-snug text-muted-foreground">{x.frase}</span>
                            </button>
                        );
                    })}
                </div>
                {d.tipo === "animacion" && <OpcionesAnimacion a={d.animacion} />}
                {d.tipo === "video" && <OpcionesVideo v={d.video} />}
                {d.tipo === "fotos" && <OpcionesFotos f={d.fotos} />}
                {d.tipo === "widgets" && <OpcionesWidgets tipos={d.widgets.tipos} />}
                {d.tipo === "app" && <OpcionesApp app={d.app} />}
                {d.tipo === "programa" && <OpcionesPrograma medio={d.programa.medio} />}
                {d.tipo !== "fondo" && (
                    <Interruptor nombre="Interactivo" frase={d.interactivo ? "Puedes tocar y usar lo que se ve. Sal con el botón Salir o con Escape." : "Cualquier toque o tecla vuelve a StarSeed."}
                        valor={d.interactivo} onCambio={(interactivo) => cambiarDiseno({ interactivo })} />
                )}
            </Bloque>

            <Bloque titulo="Reloj">
                <Interruptor nombre="Mostrar el reloj" valor={d.reloj.visible} onCambio={(visible) => reloj({ visible })} />
                {d.reloj.visible && (
                    <div className="space-y-4">
                        <Fichas nombre="Estilo" valor={d.reloj.estilo} opciones={ESTILOS_RELOJ} onCambio={(estilo) => reloj({ estilo })} />
                        <div className="flex flex-wrap gap-6">
                            <div className="space-y-2">
                                <span className="block text-xs font-semibold">Lugar</span>
                                <div role="group" aria-label="Lugar del reloj" className="grid w-fit grid-cols-3 gap-1 rounded-xl border border-border/60 bg-card/40 p-1">
                                    {POSICIONES.map((p) => (
                                        <button key={p.id} type="button" aria-pressed={d.reloj.posicion === p.id} aria-label={p.nombre} title={p.nombre} onClick={() => reloj({ posicion: p.id })}
                                            className="grid h-11 w-14 cursor-pointer place-items-center rounded-lg transition-colors duration-200 hover:bg-card/80">
                                            <span aria-hidden className={cn("rounded-full transition-all duration-200", d.reloj.posicion === p.id ? "h-3 w-6 bg-primary" : "h-1.5 w-1.5 bg-muted-foreground/60")} />
                                        </button>
                                    ))}
                                </div>
                            </div>
                            <div className="space-y-2">
                                <span className="block text-xs font-semibold">Color</span>
                                <div role="group" aria-label="Color del reloj" className="flex max-w-[13rem] flex-wrap gap-1.5">
                                    {COLORES_RELOJ.map((c) => (
                                        <button key={c} type="button" aria-label={`Color ${c}`} aria-pressed={d.reloj.color === c} onClick={() => reloj({ color: c })}
                                            className={cn("h-11 w-11 cursor-pointer rounded-xl border-2 transition-colors duration-200", d.reloj.color === c ? "border-primary" : "border-transparent hover:border-border")}>
                                            <span aria-hidden className="mx-auto block h-7 w-7 rounded-full border border-black/30" style={{ background: c }} />
                                        </button>
                                    ))}
                                    <input type="color" value={d.reloj.color} onChange={(e) => reloj({ color: e.target.value })} aria-label="Otro color" className="h-11 w-11 cursor-pointer rounded-xl border border-border/60 bg-transparent p-1" />
                                </div>
                            </div>
                        </div>
                        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <Nivel nombre="Tamaño" valor={d.reloj.tamano} min={0.5} max={2} paso={0.05} lectura={porciento(d.reloj.tamano)} onCambio={(tamano) => reloj({ tamano })} />
                            <Nivel nombre="Opacidad" valor={d.reloj.opacidad} min={0.2} max={1} paso={0.05} lectura={porciento(d.reloj.opacidad)} onCambio={(opacidad) => reloj({ opacidad })} />
                        </div>
                        <Fichas nombre="Letra" valor={d.reloj.letra} opciones={LETRAS} onCambio={(letra) => reloj({ letra })} />
                        <Fichas nombre="Fecha" valor={d.reloj.fecha} opciones={FECHAS} onCambio={(fecha) => reloj({ fecha })} />
                        <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2">
                            <Interruptor nombre="Formato de 12 horas" valor={d.reloj.doceHoras} onCambio={(doceHoras) => reloj({ doceHoras })} />
                            <Interruptor nombre="Segundos" valor={d.reloj.segundos} onCambio={(segundos) => reloj({ segundos })} />
                            <Interruptor nombre="Resplandor" valor={d.reloj.brillo} onCambio={(brillo) => reloj({ brillo })} />
                        </div>
                        <label className="block space-y-1.5 text-xs font-semibold">
                            Tu frase
                            <Input value={d.reloj.mensaje} maxLength={120} placeholder="Escribe algo para verlo bajo el reloj" onChange={(e) => reloj({ mensaje: e.target.value })} className="min-h-11 font-normal" />
                        </label>
                    </div>
                )}
            </Bloque>

            <Bloque titulo="Ambiente" frase="De fábrica tu fondo se ve tal cual, sin nada encima.">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                    <Nivel nombre="Oscurecer" valor={d.ambiente.oscurecer} min={0} max={0.8} paso={0.05} lectura={porciento(d.ambiente.oscurecer)} onCambio={(oscurecer) => ambiente({ oscurecer })} />
                    <Nivel nombre="Desenfocar" valor={d.ambiente.desenfoque} min={0} max={30} paso={1} lectura={`${d.ambiente.desenfoque} px`} onCambio={(desenfoque) => ambiente({ desenfoque })} />
                    <Nivel nombre="Color" valor={d.ambiente.saturacion} min={0} max={2} paso={0.05} lectura={porciento(d.ambiente.saturacion)} onCambio={(saturacion) => ambiente({ saturacion })} />
                </div>
                <Interruptor nombre="Cuidar la pantalla" frase="El reloj se mueve un poco cada minuto para no dejar marca." valor={d.ambiente.proteger} onCambio={(proteger) => ambiente({ proteger })} />
            </Bloque>

            <Bloque titulo="Tiempos y bloqueo" frase="Son de este aparato; cada uno puede llevar los suyos.">
                <div className="space-y-2">
                    <SelectorMinutos etiqueta="Mostrar el salvapantallas tras" valor={t.esperaMin} deshabilitado={!t.salvapantallas} onCambio={(esperaMin) => cambiarTiempos({ esperaMin })} />
                    <Interruptor nombre="Bloqueo automático" frase={t.bloqueo ? "La pantalla descansa cuando no la usas." : "La pantalla sigue encendida mientras StarSeed está a la vista."} valor={t.bloqueo} onCambio={(bloqueo) => cambiarTiempos({ bloqueo })} />
                    {t.bloqueo && <SelectorMinutos etiqueta="Apagar la pantalla tras" valor={t.apagarMin} conAparato onCambio={(apagarMin) => cambiarTiempos({ apagarMin })} />}
                    {t.bloqueo && t.apagarMin > 0 && <Interruptor nombre="Pedir la clave al volver" frase="Si tienes PIN, contraseña o huella en «Bloqueo del dispositivo»." valor={t.pedirClave} onCambio={(pedirClave) => cambiarTiempos({ pedirClave })} />}
                </div>
                {aviso && <p role="status" className="text-xs text-amber-300">{aviso}</p>}
                <p className="max-w-prose text-xs text-muted-foreground">
                    StarSeed pone la pantalla en negro a la hora que elijas y deja que tu aparato la apague. Funciona con StarSeed abierto y a la vista: el tiempo general del teléfono o la computadora se cambia en sus propios ajustes.
                </p>
            </Bloque>

            <Bloque titulo="Tus aparatos">
                <Interruptor nombre="Diseño propio en este aparato" frase={propio ? "Lo que cambies aquí se queda en este aparato." : "El mismo diseño en todos los aparatos de tu cuenta."} valor={propio} onCambio={usarDisenoPropio} />
            </Bloque>
        </div>
    );
}
