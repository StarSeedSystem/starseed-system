"use client";
/** La pantalla del salvapantallas y la de pantalla apagada (SAL1224). La monta `SalvapantallasMontaje` a demanda. */
import { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";
import { TELON } from "@/components/perf/perf-gate";
import type { DisenoSalva } from "@/lib/salvapantallas/config";
import type { FasePantalla } from "@/lib/salvapantallas/inactividad";
import { ContenidoSalva } from "./contenido-salva";

/** Por encima del OS; la pantalla de bloqueo queda debajo y se ve al salir. */
const Z = 2_147_483_100;
/** Lo que hay que mover el ratón para salir: un roce en la mesa no cuenta. */
const UMBRAL_PX = 14;

interface Props {
    fase: Exclude<FasePantalla, "normal">;
    diseno: DisenoSalva;
    /** Con la pantalla bloqueada no se enseñan ni se tocan widgets ni apps: solo el fondo y el reloj. */
    bloqueado: boolean;
    onSalir: () => void;
    onActividad: () => void;
}

export default function PantallaSalva({ fase, diseno: elegido, bloqueado, onSalir, onActividad }: Props) {
    const capa = useRef<HTMLDivElement>(null);
    const diseno = useMemo<DisenoSalva>(
        () => (bloqueado && (elegido.tipo === "widgets" || elegido.tipo === "app") ? { ...elegido, tipo: "fondo" } : elegido),
        [elegido, bloqueado],
    );
    const interactivo = fase === "salvapantallas" && diseno.interactivo && !bloqueado && diseno.tipo !== "fondo";
    const sobreFondo = fase === "salvapantallas" && (diseno.tipo === "fondo" || diseno.tipo === "widgets");

    useEffect(() => {
        const html = document.documentElement;
        html.setAttribute("data-salvapantallas", sobreFondo ? "fondo" : "lleno");
        html.toggleAttribute("data-salva-interactivo", interactivo);
    }, [sobreFondo, interactivo]);

    // El foco sale de donde estaba (nadie escribe a ciegas en un formulario) y vuelve al terminar.
    useEffect(() => {
        const previo = document.activeElement as HTMLElement | null;
        capa.current?.focus({ preventScroll: true });
        return () => {
            document.documentElement.removeAttribute("data-salvapantallas");
            document.documentElement.removeAttribute("data-salva-interactivo");
            try { previo?.focus?.({ preventScroll: true }); } catch { /* ya no está */ }
        };
    }, []);

    useEffect(() => {
        let origen: { x: number; y: number } | null = null;
        const mover = (e: PointerEvent) => {
            if (interactivo) { onActividad(); return; }
            if (!origen) { origen = { x: e.clientX, y: e.clientY }; return; }
            if (Math.hypot(e.clientX - origen.x, e.clientY - origen.y) > UMBRAL_PX) onSalir();
        };
        const tocar = (e: Event) => {
            if (interactivo) { onActividad(); return; }
            // El toque que despierta la pantalla no debe pulsar nada: se sale en el clic, con la capa aún delante.
            e.stopPropagation();
            if (e.type !== "pointerdown") onSalir();
        };
        const tecla = (e: KeyboardEvent) => {
            if (interactivo && e.key !== "Escape") { onActividad(); return; }
            e.preventDefault();
            e.stopImmediatePropagation();
            onSalir();
        };
        const c = capa.current;
        window.addEventListener("pointermove", mover, { passive: true });
        window.addEventListener("keydown", tecla, true);
        for (const t of ["pointerdown", "click", "wheel"]) c?.addEventListener(t, tocar, { passive: true });
        return () => {
            window.removeEventListener("pointermove", mover);
            window.removeEventListener("keydown", tecla, true);
            for (const t of ["pointerdown", "click", "wheel"]) c?.removeEventListener(t, tocar);
        };
    }, [interactivo, onSalir, onActividad]);

    return (
        <>
            {/* Por si la escena del fondo no carga o este aparato no la monta. */}
            {sobreFondo && <div aria-hidden data-salva-capa className="pointer-events-none fixed inset-0 -z-[60]" style={{ background: TELON }} />}
            <div ref={capa} tabIndex={-1} data-salva-capa data-testid="salvapantallas" data-fase={fase}
                role="region" aria-label={fase === "apagada" ? "Pantalla apagada" : "Salvapantallas"}
                className="fixed inset-0 touch-none select-none outline-none data-[tocable=true]:touch-auto"
                data-tocable={interactivo} style={{ zIndex: Z, background: sobreFondo ? "transparent" : "#000" }}>
                {fase === "salvapantallas" && <ContenidoSalva diseno={diseno} interactivo={interactivo} />}
                {interactivo && (
                    <button type="button" onClick={onSalir}
                        className="absolute right-[max(1rem,env(safe-area-inset-right))] top-[max(1rem,env(safe-area-inset-top))] inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-black/45 px-4 text-sm text-white opacity-60 backdrop-blur transition-opacity duration-200 hover:opacity-100 focus-visible:opacity-100">
                        <X className="h-4 w-4" aria-hidden /> Salir
                    </button>
                )}
            </div>
        </>
    );
}
