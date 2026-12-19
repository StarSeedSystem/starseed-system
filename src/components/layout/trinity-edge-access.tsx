"use client";

/*
 * TrinityEdgeAccess — Menú StarSeed Móvil · Bloque 4.
 * ----------------------------------------------------------------------
 * En pantallas táctiles abrir los 4 menús cardinales con los SENSORES de
 * perímetro (hover/dwell de ratón) es imposible, y los gestos de borde del
 * SO (atrás, centro de control) chocan con cualquier swipe pegado a la
 * orilla. Este componente ofrece DOS vías 100% configurables y aditivas:
 *
 *   1) ASAS DE BORDE — una píldora fina, no intrusiva, centrada en cada
 *      orilla (color cardinal). Un toque abre/cierra ese menú. Longitud,
 *      grosor y opacidad en reposo se ajustan en Ajustes → Menú StarSeed.
 *
 *   2) DESLIZAR DESDE LA ORILLA — empezar el dedo en los ~28px del borde y
 *      arrastrar hacia dentro: en cuanto el gesto demuestra intención (unos
 *      10 px, en la dirección del eje) la cortina aparece BAJO EL DEDO y lo
 *      sigue 1:1; al soltar se queda abierta si se recorrió la «sensibilidad»
 *      configurada o si hubo latigazo, y si no vuelve a su borde
 *      (src/lib/gestos/sesion-borde.ts + useArrastrePanel).
 *
 * Se escucha con Touch Events PASIVOS en window: nunca bloquean ni retrasan
 * el desplazamiento de la página. Las asas, además, aceptan arrastre con
 * ratón o lápiz (Pointer Events) para quien usa una tableta con puntero.
 *
 * No duplica lógica: ambas vías hacen toggle con el MISMO
 * `usePerimeter().setActiveEdge` que usan los sensores de ratón, el
 * Menú StarSeed FAB y los atajos. El ratón nunca pasa por aquí (solo eventos
 * touch). Nada de esto sustituye a los sensores existentes ni al FAB.
 *
 * SOP: architecture/integracion-portal-starseed-os.md · "Menú StarSeed Móvil · Bloque 4".
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePerimeter, PerimeterEdge } from "@/context/perimeter-context";
import { useAppearance } from "@/context/appearance-context";
import { cn } from "@/lib/utils";
import { useRitoActivo } from "@/lib/ui/rito-activo";
import { detectEdgeGesture } from "@/lib/layout/edge-utils";
import {
    cancelarSesionBorde,
    ejeDe,
    evaluarIntencion,
    iniciarSesionBorde,
    instanteDeEvento,
    ladoDeBorde,
    moverSesionBorde,
    signoCierre,
    soltarSesionBorde,
    type Muestra,
} from "@/lib/gestos";
import { useArrastreDesdeBorde } from "@/hooks/use-arrastre-desde-borde";
import styles from "./trinity-edge-access.module.css";
import { puntoSobreVentanaLlamada } from "@/lib/llamadas/superficie/zona-llamada"; // LLA1112B

type Edge = Exclude<PerimeterEdge, null>;

const EDGE_META: Record<Edge, { side: "top" | "bottom" | "left" | "right"; color: string; label: string }> = {
    zenith: { side: "top", color: "#007FFF", label: "Zenith · Guía IA y explorador" },
    anchor: { side: "bottom", color: "#DC143C", label: "Anchor · Dock" },
    horizon: { side: "left", color: "#39FF14", label: "Horizon · Lienzo de creación" },
    logic: { side: "right", color: "#FFBF00", label: "Logic · Centro de control" },
};

const EDGE_HOTZONE_PX = 28; // banda desde la orilla donde nace el deslizamiento
const INTENCION_TACTIL_PX = 10; // lo que el dedo recorre antes de «agarrar» la cortina

interface EdgeAccessConfig {
    mode: "auto" | "on" | "off";
    edges: Record<Edge, { handle: boolean; swipe: boolean }>;
    handleLength: number;
    handleThickness: number;
    handleOpacity: number;
    swipeThreshold: number;
}

const FALLBACK: EdgeAccessConfig = {
    mode: "auto",
    edges: {
        zenith: { handle: true, swipe: true },
        horizon: { handle: true, swipe: true },
        logic: { handle: true, swipe: true },
        anchor: { handle: true, swipe: true },
    },
    handleLength: 28,
    handleThickness: 5,
    handleOpacity: 0.22,
    swipeThreshold: 56,
};

function eligibleAuto(): boolean {
    if (typeof window === "undefined") return false;
    return window.matchMedia("(pointer: coarse)").matches || window.innerWidth <= 1024;
}

export function TrinityEdgeAccess() {
    const { activeEdge, setActiveEdge } = usePerimeter();
    const { config } = useAppearance();
    const cfg: EdgeAccessConfig = { ...FALLBACK, ...(config?.trinity?.edgeAccess as EdgeAccessConfig | undefined) };

    const [mounted, setMounted] = useState(false);
    const [autoOk, setAutoOk] = useState(false);
    const [ghost, setGhost] = useState<{ edge: Edge; x: number; y: number } | null>(null);

    // refs vivas para los listeners globales (no re-suscribir al cambiar ajustes)
    const cfgRef = useRef(cfg);
    const activeRef = useRef(activeEdge);
    useEffect(() => { cfgRef.current = cfg; });
    useEffect(() => { activeRef.current = activeEdge; }, [activeEdge]);

    useEffect(() => {
        setMounted(true);
        const evalAuto = () => setAutoOk(eligibleAuto());
        evalAuto();
        const mq = window.matchMedia("(pointer: coarse)");
        window.addEventListener("resize", evalAuto);
        try { mq.addEventListener("change", evalAuto); } catch { /* Safari viejo */ }
        return () => {
            window.removeEventListener("resize", evalAuto);
            try { mq.removeEventListener("change", evalAuto); } catch { /* noop */ }
        };
    }, []);

    // (Ola 228 · R1F) Rito de verdad en primer plano: ni asas ni gestos de
    // borde pueden disparar un menú cardinal mientras haya un rito activo.
    const rito = useRitoActivo();

    const enabled = !rito && mounted && cfg.mode !== "off" && (cfg.mode === "on" || autoOk);

    // ── Deslizamiento desde cada orilla ─────────────────────────────
    const gestureRef = useRef<{
        edge: Edge;
        inicio: Muestra;
        activo: boolean;
    } | null>(null);

    // Asas: arrastre con ratón o lápiz (el dedo lo gestionan los Touch Events de abajo).
    const { manejadoresPara } = useArrastreDesdeBorde({
        abrir: (b) => setActiveEdge(b),
        umbralAperturaPx: cfg.swipeThreshold,
    });

    useEffect(() => {
        if (!enabled) return;

        const detectEdge = (x: number, y: number): Edge | null => {
            const w = window.innerWidth, h = window.innerHeight;
            const c = cfgRef.current;
            return detectEdgeGesture({
                x,
                y,
                width: w,
                height: h,
                hotZonePx: EDGE_HOTZONE_PX,
                enabledEdges: {
                    zenith: c.edges.zenith.swipe,
                    anchor: c.edges.anchor.swipe,
                    horizon: c.edges.horizon.swipe,
                    logic: c.edges.logic.swipe,
                },
            });
        };

        // Instante real del toque (timeStamp), no el de cuando se atiende: con el hilo
        // principal ocupado un latigazo se mediría como un arrastre lento.
        const muestra = (t: Touch, e: TouchEvent): Muestra => ({
            x: t.clientX,
            y: t.clientY,
            t: instanteDeEvento(e.timeStamp, performance.now()),
        });

        const onStart = (e: TouchEvent) => {
            if (gestureRef.current) return;
            if (activeRef.current) return; // ya hay un menú abierto
            if (e.touches.length !== 1) return;
            const t = e.touches[0];
            // LLA1112B: un dedo que nace sobre la ventana de una llamada pulsa SU botón; no abre el dock aunque se deslice un poco.
            if (puntoSobreVentanaLlamada(t.clientX, t.clientY)) return;
            const edge = detectEdge(t.clientX, t.clientY);
            if (!edge) return;
            gestureRef.current = { edge, inicio: muestra(t, e), activo: false };
        };

        const onMove = (e: TouchEvent) => {
            const g = gestureRef.current;
            if (!g) return;
            const t = e.touches[0];
            if (!t) return;
            const m = muestra(t, e);
            if (g.activo) {
                moverSesionBorde(m);
                return;
            }
            // Intención: hacia DENTRO de la pantalla y alineado con el eje de la
            // cortina; un gesto paralelo al borde es desplazamiento de la página.
            const lado = ladoDeBorde(g.edge);
            const r = evaluarIntencion(ejeDe(lado), m.x - g.inicio.x, m.y - g.inicio.y, {
                umbralPx: INTENCION_TACTIL_PX,
                anguloMaxGrados: 40,
                soloHacia: (-signoCierre(lado)) as 1 | -1,
            });
            if (r === "pendiente") return;
            if (r === "rechazada") { gestureRef.current = null; return; }
            g.activo = true;
            iniciarSesionBorde(g.edge, m, cfgRef.current.swipeThreshold);
            setActiveEdge(g.edge);
            try { (navigator as Navigator & { vibrate?: (p: number) => boolean }).vibrate?.(8); } catch { /* opcional */ }
            setGhost({ edge: g.edge, x: t.clientX, y: t.clientY });
            window.setTimeout(() => setGhost(null), 520);
        };

        const onEnd = (e: TouchEvent) => {
            const g = gestureRef.current;
            gestureRef.current = null;
            if (!g?.activo) return;
            const t = e.changedTouches[0];
            soltarSesionBorde(t ? muestra(t, e) : undefined);
        };

        const onCancel = () => {
            const g = gestureRef.current;
            gestureRef.current = null;
            // El sistema (gesto «atrás», centro de control…) se quedó el dedo: la cortina vuelve.
            if (g?.activo) cancelarSesionBorde();
        };

        window.addEventListener("touchstart", onStart, { passive: true });
        window.addEventListener("touchmove", onMove, { passive: true });
        window.addEventListener("touchend", onEnd, { passive: true });
        window.addEventListener("touchcancel", onCancel, { passive: true });
        return () => {
            window.removeEventListener("touchstart", onStart);
            window.removeEventListener("touchmove", onMove);
            window.removeEventListener("touchend", onEnd);
            window.removeEventListener("touchcancel", onCancel);
        };
    }, [enabled, setActiveEdge]);

    const toggle = useCallback((edge: Edge) => {
        setActiveEdge(activeRef.current === edge ? null : edge);
    }, [setActiveEdge]);

    if (!enabled) return null;

    const len = `${Math.min(Math.max(cfg.handleLength, 10), 60)}%`;
    const thick = `${Math.min(Math.max(cfg.handleThickness, 3), 12)}px`;
    const gap = "max(8px, env(safe-area-inset-top, 0px))";

    const handleStyle = (edge: Edge): React.CSSProperties => {
        const { side, color } = EDGE_META[edge];
        const common: React.CSSProperties = {
            ["--pc" as string]: color,
            ["--rest-opacity" as string]: String(cfg.handleOpacity),
        };
        if (side === "top") return { ...common, top: "max(6px, env(safe-area-inset-top,0px))", left: 0, right: 0, marginInline: "auto", width: len, maxWidth: "calc(100vw - 24px)", height: thick };
        if (side === "bottom") return { ...common, bottom: "max(6px, env(safe-area-inset-bottom,0px))", left: 0, right: 0, marginInline: "auto", width: len, maxWidth: "calc(100vw - 24px)", height: thick };
        if (side === "left") return { ...common, left: "max(6px, env(safe-area-inset-left,0px))", top: 0, bottom: 0, marginBlock: "auto", height: len, maxHeight: "calc(100vh - 24px)", width: thick };
        return { ...common, right: "max(6px, env(safe-area-inset-right,0px))", top: 0, bottom: 0, marginBlock: "auto", height: len, maxHeight: "calc(100vh - 24px)", width: thick };
    };

    return (
        <>
            {(Object.keys(EDGE_META) as Edge[]).map((edge) =>
                cfg.edges[edge]?.handle ? (
                    <button
                        key={edge}
                        type="button"
                        aria-label={`${EDGE_META[edge].label} (toca o desliza desde el borde)`}
                        title={EDGE_META[edge].label}
                        data-trinity-edge={edge}
                        data-trinity-edge-handle={edge}
                        className={cn(styles.handle, activeEdge === edge && styles.handleActive, "cursor-pointer")}
                        style={handleStyle(edge)}
                        onClick={() => toggle(edge)}
                        {...manejadoresPara(edge)}
                    >
                        <span className={styles.pill} aria-hidden />
                    </button>
                ) : null
            )}

            {ghost && (
                <span
                    className={styles.swipeGhost}
                    style={{
                        ["--pc" as string]: EDGE_META[ghost.edge].color,
                        left: ghost.x - 40,
                        top: ghost.y - 40,
                        width: 80,
                        height: 80,
                    }}
                    aria-hidden
                />
            )}
        </>
    );
}
