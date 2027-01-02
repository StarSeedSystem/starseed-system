"use client";

/**
 * Panel de cristal con refracción opcional en los bordes (REP0102).
 * Apagado por defecto. No descarga ni ejecuta nada de fuera: es un filtro SVG local.
 * La idea es la de dashersw/liquid-glass-js (MIT); no usa ni copia su código.
 * Sin soporte (solo Chromium lo pinta) queda el cristal que ponga `className`.
 */

import * as React from "react";
import { useNivelMovimiento } from "@/hooks/use-nivel-movimiento";
import type { NivelMovimiento } from "@/lib/movimiento/nivel";

export interface SenalesRefraccion {
    activo: boolean;
    soportado: boolean;
    movimiento: NivelMovimiento;
    transparenciaReducida: boolean;
    memoriaGb: number | undefined;
}

export function decidirRefraccion(s: SenalesRefraccion): boolean {
    const modesto = s.memoriaGb !== undefined && s.memoriaGb <= 4;
    return s.activo && s.soportado && s.movimiento === "completo" && !s.transparenciaReducida && !modesto;
}

/** Mapa de desplazamiento: rojo = eje X, azul = eje Y; el centro (#800080) no se mueve. */
export function mapaDeBordes(ancho: number, alto: number, borde: number, radio: number): string {
    const b = Math.min(borde, ancho / 2, alto / 2);
    const degradado = (id: string, color: string, fin: string) =>
        `<linearGradient id="${id}" ${fin}><stop stop-color="#000"/><stop offset="1" stop-color="${color}"/></linearGradient>`;
    const todo = 'width="100%" height="100%"';
    const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}">` +
        degradado("x", "#f00", "") + degradado("y", "#00f", 'x2="0" y2="1"') +
        `<rect ${todo} fill="#000"/><rect ${todo} fill="url(#x)"/>` +
        `<rect ${todo} fill="url(#y)" style="mix-blend-mode:screen"/>` +
        `<rect x="${b}" y="${b}" width="${ancho - 2 * b}" height="${alto - 2 * b}" rx="${radio}" fill="#800080" style="filter:blur(${b / 2}px)"/></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// Safari y Firefox aceptan `url()` en backdrop-filter pero no lo pintan (y perderían el desenfoque).
function haySoporte(): boolean {
    const nav = navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } };
    const chromium = nav.userAgentData?.brands?.some((m) => m.brand === "Chromium") ?? false;
    return chromium && (globalThis.CSS?.supports?.("backdrop-filter", "url(#a)") ?? false);
}

const CONSULTA_OPACO = "(prefers-reduced-transparency: reduce)";
const pideOpaco = () => window.matchMedia?.(CONSULTA_OPACO).matches ?? false;
function suscribirOpaco(avisar: () => void): () => void {
    const mq = window.matchMedia?.(CONSULTA_OPACO);
    mq?.addEventListener?.("change", avisar);
    return () => mq?.removeEventListener?.("change", avisar);
}

export type CristalRefraccionProps = React.HTMLAttributes<HTMLDivElement> & { activo?: boolean };

export function CristalRefraccion({ activo = false, style, children, ...resto }: CristalRefraccionProps) {
    const ref = React.useRef<HTMLDivElement>(null);
    const id = `refraccion-${React.useId().replace(/[^a-zA-Z0-9]/g, "")}`;
    const movimiento = useNivelMovimiento();
    const transparenciaReducida = React.useSyncExternalStore(suscribirOpaco, pideOpaco, () => false);
    const [caja, setCaja] = React.useState<{ ancho: number; alto: number; radio: number } | null>(null);

    React.useEffect(() => {
        const el = ref.current;
        const memoriaGb = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
        const senales = { activo, soportado: haySoporte(), movimiento, transparenciaReducida, memoriaGb };
        if (!el || !decidirRefraccion(senales)) return setCaja(null);
        const medir = () =>
            setCaja({ ancho: el.offsetWidth, alto: el.offsetHeight, radio: parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0 });
        medir();
        const observador = new ResizeObserver(medir);
        observador.observe(el);
        return () => observador.disconnect();
    }, [activo, movimiento, transparenciaReducida]);

    // Medio desenfoque: con el entero la refracción no se ve; con menos, el texto pierde contraste.
    const filtro = caja
        ? `url(#${id}) blur(calc(var(--glass-blur, 20px) / 2)) saturate(var(--glass-saturation, 180%))`
        : undefined;

    return (
        <div ref={ref} {...resto} style={filtro ? { ...style, backdropFilter: filtro } : style}>
            {children}
            {caja && (
                <svg aria-hidden="true" focusable="false" width="0" height="0" className="pointer-events-none absolute">
                    <filter id={id} filterUnits="userSpaceOnUse" x="0" y="0" width={caja.ancho} height={caja.alto} colorInterpolationFilters="sRGB">
                        <feImage href={mapaDeBordes(caja.ancho, caja.alto, 20, caja.radio)} x="0" y="0" width={caja.ancho} height={caja.alto} result="mapa" />
                        <feDisplacementMap in="SourceGraphic" in2="mapa" scale="-28" xChannelSelector="R" yChannelSelector="B" />
                    </filter>
                </svg>
            )}
        </div>
    );
}
