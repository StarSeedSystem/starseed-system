"use client";

// Abrir una votación en tres gestos: para qué es, qué se pregunta y con qué seguridad.
import { useState } from "react";
import { ArrowLeft, Plus, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { chat } from "@/ai/client/chat";
import { crearVotacion, type NuevaVotacion } from "@/lib/democracia/datos";
import { NIVELES, PLANTILLAS, TIPOS, nivelesPara, type Ambito, type NivelVotacion, type Plantilla, type TipoVotacion } from "@/lib/democracia/votaciones";
import { fechaLocal, horaLocal } from "@/lib/democracia/asambleas";
import { Area, Boton, Campo, Casilla, Entrada, Selector, TEMAS, temaDe } from "./comun";

export const paraInput = (d: Date) => `${fechaLocal(d)}T${horaLocal(d)}`;
const enHoras = (h: number) => paraInput(new Date(Date.now() + h * 3_600_000 + 5 * 60_000));

export interface CrearVotacionProps {
    abierto: boolean;
    alCerrar: () => void;
    ambito: Ambito;
    ambitoRef: string | null;
    alCrear?: (id: string, titulo: string) => void;
    /** Devuelve la votación sin crearla: la abre quien llama (por ejemplo, al publicar). */
    alPreparar?: (datos: NuevaVotacion) => void;
    /** Lo que ya está escrito fuera del formulario. */
    inicio?: { titulo?: string; opciones?: string[] };
    /** Solo plantillas de este tema (por ejemplo, música en un evento). */
    tema?: string;
}

export function CrearVotacion({ abierto, alCerrar, ambito, ambitoRef, alCrear, alPreparar, inicio, tema: temaFijo }: CrearVotacionProps) {
    const [plantilla, setPlantilla] = useState<Plantilla | null>(null);
    const cerrar = () => { setPlantilla(null); alCerrar(); };
    const caben = PLANTILLAS.filter((p) => !temaFijo || p.tema === temaFijo).map((p) => {
        const niveles = nivelesPara(ambito, p.tipo);
        return niveles.includes(p.nivel) ? p : { ...p, nivel: niveles[0] };
    }).filter((p) => p.id !== "politica" || p.nivel === "importante");
    return (
        <Dialog open={abierto} onOpenChange={(o) => !o && cerrar()}>
            <DialogContent className="max-w-2xl">
                <DialogHeader>
                    <DialogTitle>{plantilla ? plantilla.nombre : "¿Qué queréis decidir?"}</DialogTitle>
                    <DialogDescription>{plantilla ? plantilla.frase : "Elige un punto de partida. Todo se puede cambiar después."}</DialogDescription>
                </DialogHeader>
                <div className="-mx-1 mt-4 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
                    {!plantilla ? (
                        <ul className="grid gap-2 sm:grid-cols-2">
                            {caben.map((p) => {
                                const t = temaDe(p.tema);
                                const I = t.icono;
                                return (
                                    <li key={p.id}>
                                        <button type="button" onClick={() => setPlantilla(p)} className="flex h-full min-h-16 w-full cursor-pointer items-center gap-3 rounded-xl bg-white/[0.06] p-3 text-left transition-colors duration-200 hover:bg-white/[0.12] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#34D399]">
                                            <I className="h-5 w-5 shrink-0" style={{ color: t.color }} aria-hidden />
                                            <span className="min-w-0"><span className="block text-sm font-semibold text-white">{p.nombre}</span><span className="block text-xs text-white/65">{p.frase}</span></span>
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : <Formulario key={plantilla.id} plantilla={plantilla} ambito={ambito} ambitoRef={ambitoRef} inicio={inicio} alVolver={() => setPlantilla(null)} alPreparar={alPreparar && ((d) => { alPreparar(d); cerrar(); })} alCrear={(id, titulo) => { alCrear?.(id, titulo); cerrar(); }} />}
                </div>
            </DialogContent>
        </Dialog>
    );
}

function Formulario({ plantilla: p, ambito, ambitoRef, inicio, alVolver, alPreparar, alCrear }: { plantilla: Plantilla; ambito: Ambito; ambitoRef: string | null; inicio?: CrearVotacionProps["inicio"]; alVolver: () => void; alPreparar?: (d: NuevaVotacion) => void; alCrear: (id: string, titulo: string) => void }) {
    const [titulo, setTitulo] = useState(inicio?.titulo || p.titulo);
    const [detalle, setDetalle] = useState("");
    const [tema, setTema] = useState(p.tema);
    const [tipo, setTipo] = useState<TipoVotacion>(p.tipo);
    const [nivel, setNivel] = useState<NivelVotacion>(p.nivel);
    const [opciones, setOpciones] = useState((p.opciones.length && inicio?.opciones?.length ? inicio.opciones : p.opciones).map((texto) => ({ texto, cupo: "1" })));
    const [cierra, setCierra] = useState(p.horas ? enHoras(p.horas) : "");
    const [sugerencias, setSugerencias] = useState(!!p.sugerencias || p.tipo === "cola");
    const [quorum, setQuorum] = useState("2");
    const [umbral, setUmbral] = useState("60");
    const [ocupado, setOcupado] = useState(false);
    const [pensando, setPensando] = useState(false);

    const niveles = nivelesPara(ambito, tipo);
    const conOpciones = tipo !== "si_no" && tipo !== "cola";
    const puedeSugerir = conOpciones && ["unica", "multiple"].includes(tipo) && nivel !== "secreta" && nivel !== "importante";
    const escritas = opciones.filter((o) => o.texto.trim());
    const necesitaCierre = nivel === "secreta" || nivel === "importante";
    const falta = !titulo.trim() ? "Escribe la pregunta." : conOpciones && escritas.length < (tipo === "turnos" ? 1 : 2) && !(puedeSugerir && sugerencias) ? "Añade al menos dos opciones." : necesitaCierre && !cierra ? "Pon una fecha de cierre." : null;
    const cambiarTipo = (t: TipoVotacion) => {
        setTipo(t);
        const n = nivelesPara(ambito, t);
        if (!n.includes(nivel)) setNivel(n[0]);
        if (t !== "si_no" && t !== "cola" && !opciones.length) setOpciones([{ texto: "", cupo: "1" }, { texto: "", cupo: "1" }]);
    };
    const cambiarNivel = (n: NivelVotacion) => {
        setNivel(n);
        if (n === "importante" && (!cierra || new Date(cierra).getTime() - Date.now() < 48 * 3_600_000)) setCierra(enHoras(72));
        if (n === "secreta" && !cierra) setCierra(enHoras(24));
    };
    const crear = async () => {
        const datos: NuevaVotacion = {
            titulo: titulo.trim(), detalle: detalle.trim() || undefined, tipo, tema, nivel, ambito, ambito_ref: ambitoRef,
            cierra: cierra ? new Date(cierra).toISOString() : null,
            opciones: conOpciones ? escritas.map((o) => ({ texto: o.texto.trim(), ...(tipo === "turnos" ? { cupo: Math.max(1, Number(o.cupo) || 1) } : {}) })) : undefined,
            sugerencias: tipo === "cola" || (puedeSugerir && sugerencias),
            ...(tipo === "multiple" ? { max_votos: 60 } : {}),
            ...(nivel === "importante" ? { quorum: Number(quorum) || 2, umbral: Number(umbral) || 60 } : {}),
        };
        if (alPreparar) { alPreparar(datos); return; }
        setOcupado(true);
        const r = await crearVotacion(datos);
        setOcupado(false);
        if (r.error || !r.dato) toast.error(r.error ?? "No se pudo crear.");
        else alCrear(r.dato, datos.titulo);
    };
    const ideas = async () => {
        setPensando(true);
        try {
            const r = await chat({ temperature: 0.6, messages: [{ role: "user", content: `Propón entre 3 y 6 opciones cortas, neutrales y distintas para esta votación de un grupo: "${titulo.trim()}". ${detalle.trim()}\nDevuelve SOLO un JSON: ["opción", "opción"]` }] });
            const m = (r.text || "").match(/\[[\s\S]*\]/);
            const lista = m ? (JSON.parse(m[0]) as unknown[]).filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, 6) : [];
            if (!lista.length) throw new Error("sin ideas");
            setOpciones([...escritas, ...lista.map((texto) => ({ texto: texto.trim().slice(0, 200), cupo: "1" }))]);
            toast.success("Revisa las opciones: las propuso Astraura y puedes cambiarlas.");
        } catch { toast.error("Astraura no pudo proponer opciones. Revisa tu proveedor en Ajustes › IA y modelos."); }
        setPensando(false);
    };

    return (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!falta) void crear(); }}>
            <Campo rotulo="Pregunta"><Entrada autoFocus value={titulo} maxLength={200} placeholder={tipo === "si_no" ? "¿Compramos un horno para el local?" : "¿Dónde hacemos la próxima reunión?"} onChange={(e) => setTitulo(e.target.value)} /></Campo>
            <Campo rotulo="Contexto (opcional)"><Area value={detalle} rows={2} maxLength={4000} onChange={(e) => setDetalle(e.target.value)} /></Campo>
            {conOpciones && (
                <fieldset className="space-y-2">
                    <legend className="mb-1.5 text-[13px] font-medium text-white/85">{tipo === "turnos" ? "Turnos y plazas de cada uno" : "Opciones"}</legend>
                    {opciones.map((o, i) => (
                        <div key={i} className="flex gap-2">
                            <Entrada aria-label={`${tipo === "turnos" ? "Turno" : "Opción"} ${i + 1}`} value={o.texto} maxLength={200} placeholder={tipo === "turnos" ? "Sábado de 10 a 12" : `Opción ${i + 1}`} onChange={(e) => setOpciones((s) => s.map((x, j) => (j === i ? { ...x, texto: e.target.value } : x)))} />
                            {tipo === "turnos" && <Entrada type="number" min={1} aria-label={`Plazas del turno ${i + 1}`} value={o.cupo} className="w-20 shrink-0" onChange={(e) => setOpciones((s) => s.map((x, j) => (j === i ? { ...x, cupo: e.target.value } : x)))} />}
                            <Boton tono="texto" icono={X} aria-label={`Quitar opción ${i + 1}`} onClick={() => setOpciones((s) => s.filter((_, j) => j !== i))} />
                        </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                        <Boton icono={Plus} disabled={opciones.length >= 60} onClick={() => setOpciones((s) => [...s, { texto: "", cupo: "1" }])}>Añadir opción</Boton>
                        {titulo.trim() && tipo !== "turnos" && <Boton tono="texto" icono={Sparkles} ocupado={pensando} onClick={() => void ideas()}>Pedir ideas a Astraura</Boton>}
                    </div>
                    {puedeSugerir && <Casilla rotulo="Las demás personas pueden añadir opciones" marcada={sugerencias} alCambiar={setSugerencias} />}
                </fieldset>
            )}
            <fieldset>
                <legend className="mb-1.5 text-[13px] font-medium text-white/85">Nivel</legend>
                <div className="grid gap-1.5 sm:grid-cols-2">
                    {NIVELES.filter((n) => niveles.includes(n.id)).map((n) => (
                        <label key={n.id} className={cn("flex cursor-pointer items-start gap-2.5 rounded-xl p-3 transition-colors duration-200 focus-within:outline focus-within:outline-2 focus-within:outline-[#34D399]", nivel === n.id ? "bg-emerald-400/20" : "bg-white/[0.05] hover:bg-white/[0.09]")}>
                            <input type="radio" name="nivel" checked={nivel === n.id} onChange={() => cambiarNivel(n.id)} className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-400" />
                            <span className="min-w-0"><span className="block text-sm font-medium text-white">{n.nombre}</span><span className="block text-xs text-white/65">{n.frase}</span></span>
                        </label>
                    ))}
                </div>
                <p className="mt-2 text-xs text-white/65">{NIVELES.find((n) => n.id === nivel)?.garantias.join(". ")}.</p>
            </fieldset>
            {nivel === "importante" && (
                <div className="grid grid-cols-2 gap-3">
                    <Campo rotulo="Personas que deben votar"><Entrada type="number" min={2} value={quorum} onChange={(e) => setQuorum(e.target.value)} /></Campo>
                    <Campo rotulo="Mayoría (%)"><Entrada type="number" min={60} max={100} value={umbral} onChange={(e) => setUmbral(e.target.value)} /></Campo>
                </div>
            )}
            <Campo rotulo={necesitaCierre ? "Cierra" : "Cierra (opcional)"}><Entrada type="datetime-local" value={cierra} onChange={(e) => setCierra(e.target.value)} /></Campo>
            <details className="rounded-xl bg-white/[0.04] px-3 py-2">
                <summary className="cursor-pointer py-1 text-sm text-white/80">Forma de votar y tema</summary>
                <div className="grid gap-3 py-2 sm:grid-cols-2">
                    <Campo rotulo="Forma de votar" ayuda={TIPOS.find((t) => t.id === tipo)?.frase}><Selector value={tipo} onChange={(e) => cambiarTipo(e.target.value as TipoVotacion)}>{TIPOS.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</Selector></Campo>
                    <Campo rotulo="Tema"><Selector value={tema} onChange={(e) => setTema(e.target.value)}>{Object.entries(TEMAS).map(([id, t]) => <option key={id} value={id}>{t.nombre}</option>)}</Selector></Campo>
                </div>
            </details>
            <div className="flex flex-wrap items-center gap-3">
                <Boton tono="texto" icono={ArrowLeft} onClick={alVolver}>Volver</Boton>
                <Boton type="submit" tono="fuerte" ocupado={ocupado} disabled={!!falta} className="ml-auto">{alPreparar ? "Usar esta votación" : "Abrir votación"}</Boton>
            </div>
            {falta && <p className="text-right text-xs text-white/65">{falta}</p>}
        </form>
    );
}
