"use client";

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Paso del cursor entre neuronas por la orilla (CUR1221E)
// ----------------------------------------------------------------
// Dos mitades, montadas en todas las rutas:
//  · CursorRemotoCapa: dibuja aquí el cursor StarSeed de otra neurona que
//    tiene control aceptado, y entrega sus clics y su rueda dentro de StarSeed.
//  · OrillaPaso: al tocar una orilla con neurona asignada aparece un portal;
//    un clic en él bloquea el ratón (Pointer Lock) y lo manda a esa neurona.
//    Se vuelve cruzando la misma orilla de regreso o con Esc.
// ════════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { svgCursorVivo } from "./cursor-starseed-vivo";
import { CSS_CURSOR_STARSEED } from "@/lib/desktop/cursor-starseed-css";
import { puntoCaliente } from "@/lib/desktop/cursor-starseed";
import { colorValido, idEsteAparato, leerAjustesCursor, resolverAjustesCursor } from "@/lib/desktop/cursor-ajustes";
import { NOMBRE_ORILLA, orillasDe, type Orilla } from "@/lib/desktop/cursor-paso/orillas";
import { useOrillas } from "@/lib/desktop/cursor-paso/orillas-gancho";
import {
    ColaPuntero, avanzar, golpeDeBoton, orillaTocada, puntoDeEntrada, type ArgsPuntero, type Mandar,
} from "@/lib/desktop/cursor-paso/paso";
import { EVENTO_PUNTERO_REMOTO, entregarGolpe, entregarRueda } from "@/lib/desktop/cursor-paso/recibir";

const ALTO_REMOTO = 30;
const MS_SIN_SENAL = 8000;
const MS_TOCAR = 250;
const MS_SOLTAR_ORILLA = 900;

/** Mensaje claro para cada motivo con el que la otra neurona dice que no. */
export function motivoLegible(motivo: string, nombre: string): string {
    switch (motivo) {
        case "no-autorizado":
        case "nivel":
            return `«${nombre}» todavía no te dejó controlarla. Pídele control en Control remoto y que lo acepte quien la usa.`;
        case "no-acepta-cursor":
            return `«${nombre}» tiene apagado «Recibir el cursor de mis neuronas» (Ajustes › Personalización › Cursor).`;
        case "sin-respuesta":
        case "sin-ruta":
            return `«${nombre}» no contesta por la malla ahora mismo.`;
        case "a-mano":
            return `Alguien está usando «${nombre}» a mano: el cursor vuelve.`;
        default:
            return `«${nombre}» no aceptó el cursor (${motivo}).`;
    }
}

// ── El cursor de otra neurona, aquí ─────────────────────────────────

interface Remoto { x: number; y: number; color: string; nombre: string; golpe: number }

export function CursorRemotoCapa() {
    const [remoto, setRemoto] = useState<Remoto | null>(null);
    const svgRef = useRef<HTMLDivElement>(null);
    const ultimo = useRef(0);

    useEffect(() => {
        const alPuntero = (e: Event) => {
            const a = (e as CustomEvent<ArgsPuntero>).detail;
            if (!a) return;
            ultimo.current = Date.now();
            if (a.fase === "sale") { setRemoto(null); return; }
            const px = a.x * window.innerWidth;
            const py = a.y * window.innerHeight;
            if (a.golpe) entregarGolpe(document, px, py, a.golpe);
            if (a.rueda) entregarRueda(document, px, py, a.rueda[0], a.rueda[1]);
            setRemoto((prev) => ({
                x: px, y: py,
                color: colorValido(a.color) ?? prev?.color ?? "#ff2bd6",
                nombre: a.nombre ?? prev?.nombre ?? "Otra neurona",
                golpe: a.golpe === "clic" || a.golpe === "doble" || a.golpe === "derecho" ? Date.now() : prev?.golpe ?? 0,
            }));
        };
        window.addEventListener(EVENTO_PUNTERO_REMOTO, alPuntero);
        const vigia = window.setInterval(() => {
            if (ultimo.current && Date.now() - ultimo.current > MS_SIN_SENAL) { ultimo.current = 0; setRemoto(null); }
        }, 1000);
        return () => { window.removeEventListener(EVENTO_PUNTERO_REMOTO, alPuntero); window.clearInterval(vigia); };
    }, []);

    const color = remoto?.color ?? "#ff2bd6";
    useEffect(() => {
        if (!svgRef.current) return;
        svgRef.current.innerHTML = svgCursorVivo(ALTO_REMOTO, color, false).replace("e-reposo", "e-remoto");
    }, [color, remoto !== null]);

    useEffect(() => {
        const svg = svgRef.current?.querySelector("svg");
        if (!svg || !remoto?.golpe) return;
        svg.classList.add("g-clic");
        const t = window.setTimeout(() => svg.classList.remove("g-clic"), 440);
        return () => window.clearTimeout(t);
    }, [remoto?.golpe]);

    if (!remoto) return null;
    const punta = puntoCaliente(ALTO_REMOTO);
    return (
        <div aria-live="polite" data-cursor-remoto=""
            style={{ position: "fixed", left: 0, top: 0, zIndex: 2147483646, pointerEvents: "none", transform: `translate(${remoto.x - punta.x}px, ${remoto.y - punta.y}px)` }}>
            <style>{CSS_CURSOR_STARSEED}</style>
            <div ref={svgRef} aria-hidden />
            <span style={{ display: "inline-block", marginTop: 2, marginLeft: 14, padding: "1px 6px", borderRadius: 8, fontSize: 10, fontWeight: 700, color: "#05070d", background: remoto.color, whiteSpace: "nowrap" }}>
                {remoto.nombre}
            </span>
        </div>
    );
}

// ── Mandar el cursor por la orilla ─────────────────────────────────

interface Paso { orilla: Orilla; neurona: string; nombre: string }

async function mandarPorSesion(neurona: string): Promise<{ mandar: Mandar; cerrar: () => void }> {
    const { SesionHacia } = await import("@/lib/control-remoto/canal");
    const s = new SesionHacia(neurona);
    return {
        mandar: async (a) => {
            const r = await s.orden("puntero", a as unknown as Record<string, unknown>);
            return { ok: r.ok, motivo: r.ok ? undefined : r.motivo };
        },
        cerrar: () => { void s.cerrar(); },
    };
}

export function OrillaPaso({ conectar = mandarPorSesion }: { conectar?: typeof mandarPorSesion }) {
    const almacen = useOrillas();
    const [aparato, setAparato] = useState<string | null>(null);
    const [nombres, setNombres] = useState<Record<string, string>>({});
    const [tocando, setTocando] = useState<Orilla | null>(null);
    const [paso, setPaso] = useState<Paso | null>(null);
    const pasoVivo = useRef<(Paso & { pos: { x: number; y: number } }) | null>(null);
    const cfg = orillasDe(almacen, aparato);
    const hay = cfg.activo && Object.keys(cfg.orillas).length > 0;

    useEffect(() => { setAparato(idEsteAparato()); }, []);

    useEffect(() => {
        if (!hay) return;
        let vivo = true;
        void import("@/lib/neurons/neurons").then(({ listNeurons }) => listNeurons()).then((lista) => {
            if (vivo) setNombres(Object.fromEntries(lista.map((n) => [n.id, n.name])));
        }).catch(() => undefined);
        return () => { vivo = false; };
    }, [hay]);

    // Tocar la orilla: un momento quieto en ella hace aparecer el portal.
    useEffect(() => {
        if (!hay || paso) { setTocando(null); return; }
        let dentro: { orilla: Orilla; desde: number } | null = null;
        let soltar: number | null = null;
        const alMover = (e: PointerEvent) => {
            if (e.pointerType && e.pointerType !== "mouse") return;
            const o = orillaTocada(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
            if (o && cfg.orillas[o]) {
                if (soltar !== null) { window.clearTimeout(soltar); soltar = null; }
                if (!dentro || dentro.orilla !== o) dentro = { orilla: o, desde: Date.now() };
                else if (Date.now() - dentro.desde >= MS_TOCAR) setTocando(o);
            } else if (dentro && soltar === null) {
                soltar = window.setTimeout(() => { dentro = null; soltar = null; setTocando(null); }, MS_SOLTAR_ORILLA);
            }
        };
        window.addEventListener("pointermove", alMover, { passive: true });
        return () => { window.removeEventListener("pointermove", alMover); if (soltar !== null) window.clearTimeout(soltar); };
    }, [hay, paso, cfg.orillas]);

    // El paso en marcha: ratón bloqueado, órdenes «puntero» en cola.
    const empezar = async (orilla: Orilla, cx: number, cy: number) => {
        const neurona = cfg.orillas[orilla];
        if (!neurona) return;
        const nombre = nombres[neurona] ?? "tu otra neurona";
        try {
            const r = document.body.requestPointerLock?.() as unknown;
            if (r && typeof (r as Promise<void>).then === "function") await r;
        } catch {
            toast.error("Este aparato no deja capturar el ratón", { description: "El paso por la orilla necesita bloquear el puntero (Pointer Lock)." });
            return;
        }
        setTocando(null);
        setPaso({ orilla, neurona, nombre });
        pasoVivo.current = { orilla, neurona, nombre, pos: puntoDeEntrada(orilla, cx / window.innerWidth, cy / window.innerHeight) };
    };


    useEffect(() => {
        const p = pasoVivo.current;
        if (!paso || !p) return;
        let cerrar = () => { };
        let terminado = false;
        let cola: ColaPuntero | null = null;
        const ajustes = resolverAjustesCursor(leerAjustesCursor(), aparato).ajustes;
        let miNombre = "Neurona";
        const terminar = (aviso?: string) => {
            if (terminado) return;
            terminado = true;
            cola?.poner({ fase: "sale", ...p.pos });
            window.setTimeout(() => { cola?.parar(); cerrar(); }, 1500);
            if (document.pointerLockElement) document.exitPointerLock?.();
            if (aviso) toast.error("El cursor volvió", { description: aviso });
            pasoVivo.current = null;
            setPaso(null);
        };
        void (async () => {
            try {
                const { nombreEsteAparato } = await import("@/lib/neurons/neurons");
                miNombre = (nombreEsteAparato() || miNombre).replace(/[\u0000-\u001f\u007f<>]/g, "").slice(0, 60) || "Neurona";
            } catch { /* sin nombre: «Neurona» */ }
            const c = await conectar(p.neurona);
            cerrar = c.cerrar;
            if (terminado) { cerrar(); return; }
            cola = new ColaPuntero(c.mandar, (m) => terminar(motivoLegible(m, p.nombre)));
            cola.poner({ fase: "entra", ...p.pos, color: ajustes.aura, nombre: miNombre, orilla: p.orilla });
        })();

        const alMover = (e: MouseEvent) => {
            const n = avanzar(p.orilla, p.pos, e.movementX, e.movementY, window.innerWidth, window.innerHeight);
            if (n === "vuelve") { terminar(); return; }
            p.pos = n;
            cola?.poner({ fase: "mueve", ...n });
        };
        const alBoton = (e: MouseEvent) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            const g = golpeDeBoton(e.type as Parameters<typeof golpeDeBoton>[0], e.button);
            if (g) cola?.poner({ fase: "mueve", ...p.pos, golpe: g });
        };
        const alRueda = (e: WheelEvent) => {
            e.preventDefault();
            e.stopImmediatePropagation();
            const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
            const c = (v: number) => Math.max(-2400, Math.min(2400, Math.round(v * k)));
            cola?.poner({ fase: "mueve", ...p.pos, rueda: [c(e.deltaX), c(e.deltaY)] });
        };
        const alTecla = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); terminar(); } };
        const alBloqueo = () => { if (!document.pointerLockElement) terminar(); };
        const tipos = ["mousedown", "mouseup", "click", "dblclick", "contextmenu", "auxclick", "pointerdown", "pointerup"] as const;
        document.addEventListener("mousemove", alMover, true);
        for (const t of tipos) window.addEventListener(t, alBoton as EventListener, true);
        window.addEventListener("wheel", alRueda, { capture: true, passive: false });
        window.addEventListener("keydown", alTecla, true);
        document.addEventListener("pointerlockchange", alBloqueo);
        return () => {
            document.removeEventListener("mousemove", alMover, true);
            for (const t of tipos) window.removeEventListener(t, alBoton as EventListener, true);
            window.removeEventListener("wheel", alRueda, true);
            window.removeEventListener("keydown", alTecla, true);
            document.removeEventListener("pointerlockchange", alBloqueo);
            terminar();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [paso]);

    if (paso) {
        return (
            <div role="status" style={{ position: "fixed", top: 10, left: "50%", transform: "translateX(-50%)", zIndex: 2147483646, pointerEvents: "none" }}
                className="rounded-full border border-cyan-300/40 bg-black/75 px-4 py-1.5 text-[12px] font-bold text-cyan-100 shadow-[0_0_24px_rgba(0,240,255,.35)] backdrop-blur">
                Tu cursor está en «{paso.nombre}» · vuelve por la orilla {NOMBRE_ORILLA[opuesta(paso.orilla)].toLowerCase()} de allá o pulsa Esc
            </div>
        );
    }
    if (!tocando) return null;
    const neurona = cfg.orillas[tocando];
    const vertical = tocando === "izquierda" || tocando === "derecha";
    return (
        <button type="button" data-portal-orilla={tocando} aria-label={`Pasar el cursor a «${nombres[neurona ?? ""] ?? "tu otra neurona"}»`}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); void empezar(tocando, e.clientX, e.clientY); }}
            style={{
                position: "fixed", zIndex: 2147483645,
                ...(vertical ? { top: 0, bottom: 0, width: 14, [tocando]: 0 } : { left: 0, right: 0, height: 14, [tocando === "arriba" ? "top" : "bottom"]: 0 }),
                background: `linear-gradient(${vertical ? (tocando === "izquierda" ? "90deg" : "270deg") : (tocando === "arriba" ? "180deg" : "0deg")}, rgba(0,240,255,.55), rgba(0,240,255,0))`,
                boxShadow: "0 0 18px rgba(0,240,255,.6)", border: 0, cursor: "pointer",
            }}>
            <span style={{
                position: "absolute", whiteSpace: "nowrap", padding: "3px 8px", borderRadius: 10, fontSize: 11, fontWeight: 700,
                background: "rgba(5,7,13,.85)", color: "#bff9ff", border: "1px solid rgba(0,240,255,.4)",
                ...(vertical ? { top: "50%", [tocando === "izquierda" ? "left" : "right"]: 18 } : { left: "50%", [tocando === "arriba" ? "top" : "bottom"]: 18 }),
            }}>
                Clic para pasar a «{nombres[neurona ?? ""] ?? "tu otra neurona"}»
            </span>
        </button>
    );
}

function opuesta(o: Orilla): Orilla {
    return o === "izquierda" ? "derecha" : o === "derecha" ? "izquierda" : o === "arriba" ? "abajo" : "arriba";
}

/** Las dos mitades juntas, para el layout. */
export function PasoCursorHost() {
    return (
        <>
            <CursorRemotoCapa />
            <OrillaPaso />
        </>
    );
}
