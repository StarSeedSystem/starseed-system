"use client";

/**
 * Traslados y limpiezas que propone el revisor de almacenamiento (POT1223H): se aprueban de una en una, escribiendo la
 * palabra. Habla con `/api/mando/almacenamiento/aprobar`; del servidor solo se importan TIPOS (usa `node:*`).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, CircleDashed, HardDriveUpload, Trash2 } from "lucide-react";

import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogTitle } from "@/components/ui/alert-dialog";
import type { FichaAlmacen, leerPropuesta, ResultadoAlmacen } from "@/lib/mando/almacen-aprobar";

type Propuesta = Awaited<ReturnType<typeof leerPropuesta>>;
const RUTA = "/api/mando/almacenamiento/aprobar";
/** El primer aviso del revisor (`NIVELES` en revisor_almacenamiento.py): desde aquí hacia arriba no hay nivel de aviso. */
const AVISO_GB = 15;
const BOTON = "inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs transition-colors duration-200 disabled:cursor-not-allowed disabled:opacity-50";
const TONO = { BORRAR: "border-red-400/40 text-red-200 hover:bg-red-500/10", TRASLADAR: "border-sky-400/40 text-sky-200 hover:bg-sky-500/10" };
const VERBO = { BORRAR: "Borrar", TRASLADAR: "Trasladar" };

const enGb = (gb: number) => (gb < 0.1 ? "menos de 0.1 GB" : `${gb.toFixed(1)} GB`);
const recuperable = (f: FichaAlmacen) => f.confirmacion === "TRASLADAR" ? `Se puede recuperar: queda guardado en ${f.destino}.`
    : "No pasa por la Papelera y no se puede deshacer. Solo se propone borrar lo que se vuelve a crear solo o tiene otra copia.";
const quePasara = (f: FichaAlmacen) => f.confirmacion === "BORRAR" ? `Se borrará «${f.nombre}» de esta máquina y se liberarán ${enGb(f.gb)}.`
    : `Se copiará «${f.nombre}» a ${f.destino}, se comprobará cada archivo y solo entonces se quitará de esta máquina (${enGb(f.gb)}). Puede tardar media hora.`;

export function PropuestasAlmacenamiento() {
    const [datos, setDatos] = useState<Propuesta | null>(null);
    const [sinLectura, setSinLectura] = useState(false);
    const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
    const [enviando, setEnviando] = useState<string | null>(null);
    const [elegida, setElegida] = useState<FichaAlmacen | null>(null);
    const [palabra, setPalabra] = useState("");
    const [plegado, setPlegado] = useState<boolean | null>(null); // null: lo decide el nivel de aviso
    const seguida = useRef<string | null>(null); // lo que estaba en marcha en la última lectura

    const leer = useCallback(async () => {
        try {
            const r = await fetch(RUTA, { cache: "no-store" });
            if (!r.ok) throw new Error(String(r.status));
            const p = (await r.json()) as Propuesta;
            if (p.enMarcha) setAviso(null);
            else if (seguida.current && p.ultimo?.id !== seguida.current) setAviso({ ok: false, texto: "Genesis se reinició a mitad. No se sabe cómo acabó: espera a la próxima revisión." });
            seguida.current = p.enMarcha;
            setDatos(p); setSinLectura(false);
        } catch {
            setSinLectura(true); // si ya había una lectura se conserva: un corte no es un fallo del traslado
        }
    }, []);
    const enMarcha = datos?.enMarcha ?? null;
    useEffect(() => {
        const mirar = () => { if (document.visibilityState !== "hidden") void leer(); };
        mirar();
        const cada = window.setInterval(mirar, enMarcha ? 5_000 : 60_000);
        document.addEventListener("visibilitychange", mirar);
        return () => { window.clearInterval(cada); document.removeEventListener("visibilitychange", mirar); };
    }, [enMarcha, leer]);

    const aprobar = async (f: FichaAlmacen) => {
        setElegida(null);
        setAviso(null);
        setEnviando(f.id);
        try {
            const r = await fetch(RUTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: f.id, confirmacion: palabra }) });
            const c = (await r.json().catch(() => ({}))) as Partial<ResultadoAlmacen> & { error?: string };
            if (r.status === 202) {
                seguida.current = f.id;
                setDatos((d) => d && { ...d, enMarcha: f.id });
            } else setAviso({ ok: c.aplicado === true, texto: c.detalle ? `${f.nombre}: ${c.detalle}` : c.error ?? `Genesis respondió sin un resultado (${r.status}).` });
        } catch {
            setAviso({ ok: false, texto: "Genesis no contestó: puede que haya empezado. Mira cómo va antes de repetir." });
        }
        await leer();
        setEnviando(null);
    };

    const fichas = datos?.candidatos ?? [];
    const activa = enviando ?? enMarcha;
    const conAviso = datos !== null && datos.vigente && datos.libreGb !== null && datos.libreGb < AVISO_GB;
    const abierta = plegado === null ? conAviso : !plegado;
    const fin = activa ? null : aviso ?? (datos?.ultimo ? { ok: datos.ultimo.aplicado, texto: `${datos.ultimo.nombre}: ${datos.ultimo.detalle}` } : null);
    const cuenta = `${fichas.length} ${fichas.length === 1 ? "propuesta" : "propuestas"} · ${enGb(fichas.reduce((s, f) => s + f.gb, 0))}`;
    return (
        <article data-testid="propuestas-almacenamiento" className="rounded-xl border border-white/10 bg-black/30 p-4 text-xs text-white/70 backdrop-blur">
            <button type="button" aria-expanded={abierta} onClick={() => setPlegado(abierta)} className="flex w-full cursor-pointer items-center gap-2 text-left text-sm font-semibold text-white">
                <HardDriveUpload className="h-4 w-4 text-white/70" aria-hidden /> Liberar espacio
                <span className="ml-auto text-xs font-normal text-white/60">{!datos ? "sin datos" : fichas.length ? cuenta : "sin propuestas"}</span>
                <ChevronDown className={`h-4 w-4 transition-transform duration-200 ${abierta ? "rotate-180" : ""}`} aria-hidden />
            </button>
            {activa && <p role="status" className="mt-3 flex items-center gap-2 text-sky-200"><CircleDashed className="h-3.5 w-3.5 animate-spin" aria-hidden />{`En curso: ${fichas.find((f) => f.id === activa)?.nombre ?? "un traslado o una limpieza"}`}</p>}
            {fin && <p role={fin.ok ? "status" : "alert"} className={`mt-3 ${fin.ok ? "text-emerald-300" : "text-red-300"}`}>{`${fin.ok ? "Hecho" : "Fallo"} · ${fin.texto}`}</p>}
            {sinLectura && !datos && <p role="alert" className="mt-3 text-amber-200">No se pudo leer la propuesta. <button type="button" onClick={() => void leer()} className="cursor-pointer underline">Reintentar</button></p>}
            {abierta && datos && !datos.vigente && <p className="mt-3 text-amber-200">No hay una propuesta reciente: para aprobar, espera a la próxima revisión del almacenamiento.</p>}
            {abierta && datos && fichas.length === 0 && <p className="mt-3">No hay nada que trasladar ni borrar.</p>}
            {abierta && fichas.length > 0 && <ul className="mt-3 grid gap-2 md:grid-cols-2">{fichas.map((f) => (
                <li key={f.id} className="flex flex-col items-start gap-1.5 rounded-lg border border-white/10 bg-white/5 p-3">
                    <p className="break-all text-sm font-medium text-white">{f.nombre}</p>
                    <p>Libera {enGb(f.gb)} · {f.motivo}</p>
                    <p>{f.destino ? `Va a: ${f.destino}` : "No va a ningún sitio: se borra"}</p>
                    <p>{recuperable(f)}</p>
                    <button type="button" aria-label={`${VERBO[f.confirmacion]} ${f.nombre}`} disabled={activa !== null || !datos?.vigente} onClick={() => { setPalabra(""); setElegida(f); }} className={`mt-auto ${BOTON} ${TONO[f.confirmacion]}`}>
                        {f.confirmacion === "BORRAR" ? <Trash2 className="h-3.5 w-3.5" aria-hidden /> : <HardDriveUpload className="h-3.5 w-3.5" aria-hidden />} {VERBO[f.confirmacion]}
                    </button>
                </li>))}</ul>}
            <AlertDialog open={elegida !== null} onOpenChange={(abierto) => { if (!abierto) setElegida(null); }}>
                {elegida && <AlertDialogContent><form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (palabra === elegida.confirmacion) void aprobar(elegida); }}>
                    <AlertDialogTitle>{VERBO[elegida.confirmacion]} «{elegida.nombre}»</AlertDialogTitle>
                    <AlertDialogDescription>{quePasara(elegida)} {recuperable(elegida)}</AlertDialogDescription>
                    <label className="text-sm">Escribe <strong>{elegida.confirmacion}</strong> para confirmar
                        <input value={palabra} onChange={(e) => setPalabra(e.target.value)} autoComplete="off" spellCheck={false} className="mt-1 w-full rounded-md border bg-transparent px-3 py-2 font-mono" />
                    </label>
                    <AlertDialogFooter>
                        <AlertDialogCancel type="button" className="cursor-pointer">Cancelar</AlertDialogCancel>
                        <button type="submit" disabled={palabra !== elegida.confirmacion} className={`${BOTON} ${TONO[elegida.confirmacion]}`}>Sí, {VERBO[elegida.confirmacion].toLowerCase()}</button>
                    </AlertDialogFooter>
                </form></AlertDialogContent>}
            </AlertDialog>
        </article>
    );
}
