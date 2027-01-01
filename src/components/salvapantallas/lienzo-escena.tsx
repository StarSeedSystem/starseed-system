"use client";
/** Lienzo de las escenas vivas (SAL1224): respeta el tope de cuadros del aparato y el movimiento reducido. */
import { useEffect, useRef, useState } from "react";
import { ESCENAS, type DisenoSalva } from "@/lib/salvapantallas/config";
import { crearEscena, type Pintor } from "@/lib/salvapantallas/escenas";
import { crearRitmoCuadros } from "@/lib/perf/ritmo-cuadros";

export function LienzoEscena({ animacion }: { animacion: DisenoSalva["animacion"] }) {
    const ref = useRef<HTMLCanvasElement>(null);
    const { colores, velocidad, cantidad, alternarMin } = animacion;
    const [turno, setTurno] = useState(0);
    useEffect(() => {
        setTurno(0);
        if (!alternarMin) return;
        const reloj = window.setInterval(() => setTurno((n) => n + 1), alternarMin * 60_000);
        return () => window.clearInterval(reloj);
    }, [alternarMin, animacion.escena]);
    const inicio = ESCENAS.findIndex((e) => e.id === animacion.escena);
    const escena = ESCENAS[(inicio + turno) % ESCENAS.length].id;
    const paleta = colores.join(",");

    useEffect(() => {
        const lienzo = ref.current, ctx = lienzo?.getContext("2d");
        if (!lienzo || !ctx) return;
        const quieto = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
        const puntero = { x: 0, y: 0, fuerza: 0 };
        let pintor: Pintor | null = null, antes = 0, t = 20, ultimo = -Infinity;
        const ritmo = crearRitmoCuadros();
        const medir = () => {
            const w = lienzo.clientWidth, h = lienzo.clientHeight;
            if (!w || !h) return;
            const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
            lienzo.width = Math.round(w * dpr);
            lienzo.height = Math.round(h * dpr);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            pintor = crearEscena(escena, w, h, { colores: paleta.split(","), cantidad });
            pintor(ctx, t, 0, puntero);
        };
        const mover = (e: PointerEvent) => {
            const r = lienzo.getBoundingClientRect();
            puntero.x = e.clientX - r.left;
            puntero.y = e.clientY - r.top;
            ultimo = performance.now();
        };
        const observador = new ResizeObserver(medir);
        observador.observe(lienzo);
        medir();
        if (quieto) return () => observador.disconnect();
        const cuadro = (ahora: number) => {
            const dt = Math.min(0.1, antes ? (ahora - antes) / 1000 : 0) * velocidad;
            antes = ahora;
            t += dt;
            puntero.fuerza = Math.max(0, 1 - (performance.now() - ultimo) / 2500);
            if (!document.hidden) pintor?.(ctx, t, dt, puntero);
            ritmo.pedir(cuadro);
        };
        ritmo.pedir(cuadro);
        window.addEventListener("pointermove", mover, { passive: true });
        return () => { ritmo.cancelar(); observador.disconnect(); window.removeEventListener("pointermove", mover); };
    }, [escena, paleta, cantidad, velocidad]);

    return <canvas ref={ref} aria-hidden data-escena={escena} className="absolute inset-0 h-full w-full" />;
}
