"use client";
/** Reloj del salvapantallas (SAL1224). Se mide en cqmin: ocupa lo mismo en la pantalla entera que en la vista previa. */
import { useEffect, useState, type CSSProperties } from "react";
import type { LetraReloj, RelojSalva } from "@/lib/salvapantallas/config";
import { horaEnPalabras, partirHora, textoFecha } from "@/lib/salvapantallas/hora";

const LETRAS: Record<LetraReloj, string> = {
    titulares: "var(--font-headline), sans-serif",
    cuerpo: "var(--font-inter), sans-serif",
    codigo: "var(--font-code), monospace",
    serif: "Georgia, 'Times New Roman', serif",
};

/** La hora, puntual: despierta justo al cambiar el segundo o el minuto. Null hasta montar (el servidor no sabe la hora de aquí). */
export function useHora(cadaSegundo: boolean): Date | null {
    const [ahora, setAhora] = useState<Date | null>(null);
    useEffect(() => {
        let espera = 0;
        const latir = () => {
            const d = new Date();
            setAhora(d);
            const paso = cadaSegundo ? 1000 : 60_000;
            espera = window.setTimeout(latir, paso - (d.getTime() % paso) + 15);
        };
        latir();
        return () => window.clearTimeout(espera);
    }, [cadaSegundo]);
    return ahora;
}

function Agujas({ d, reloj }: { d: Date; reloj: RelojSalva }) {
    const s = d.getSeconds(), m = d.getMinutes() + s / 60, h = (d.getHours() % 12) + m / 60;
    const aguja = (g: number, largo: number, grueso: number, op = 1) => (
        <line x1="0" y1={largo * 0.16} x2="0" y2={-largo} stroke="currentColor" strokeWidth={grueso} strokeLinecap="round" opacity={op} transform={`rotate(${g})`} />
    );
    return (
        <svg viewBox="-50 -50 100 100" style={{ width: "4.2em", height: "4.2em" }} aria-hidden>
            <circle r="48" fill="none" stroke="currentColor" strokeWidth="0.6" opacity="0.35" />
            {Array.from({ length: 60 }, (_, i) => (
                <line key={i} y1={i % 5 ? -46 : -44} y2={-47} stroke="currentColor" strokeWidth={i % 5 ? 0.35 : 1.3} strokeLinecap="round" opacity={i % 5 ? 0.4 : 0.9} transform={`rotate(${i * 6})`} />
            ))}
            {aguja(h * 30, 25, 2.6)}
            {aguja(m * 6, 37, 1.6)}
            {reloj.segundos && aguja(s * 6, 41, 0.6, 0.7)}
            <circle r="2.2" fill="currentColor" />
        </svg>
    );
}

function Orbital({ d, reloj }: { d: Date; reloj: RelojSalva }) {
    const { h, m, sufijo } = partirHora(d, reloj.doceHoras);
    const anillo = (r: number, parte: number, grueso: number, op: number) => {
        const largo = 2 * Math.PI * r, a = parte * 2 * Math.PI - Math.PI / 2;
        return (
            <g opacity={op}>
                <circle r={r} fill="none" stroke="currentColor" strokeWidth={grueso} opacity="0.18" />
                <circle r={r} fill="none" stroke="currentColor" strokeWidth={grueso} strokeLinecap="round" strokeDasharray={`${largo * parte} ${largo}`} transform="rotate(-90)" />
                <circle cx={Math.cos(a) * r} cy={Math.sin(a) * r} r={grueso * 1.7} fill="currentColor" />
            </g>
        );
    };
    return (
        <svg viewBox="-50 -50 100 100" style={{ width: "4.6em", height: "4.6em", overflow: "visible" }} aria-hidden>
            {anillo(47, ((d.getHours() % 12) + d.getMinutes() / 60) / 12, 1.4, 0.9)}
            {anillo(41, (d.getMinutes() + d.getSeconds() / 60) / 60, 0.9, 0.7)}
            {reloj.segundos && anillo(36, d.getSeconds() / 60, 0.5, 0.55)}
            <text textAnchor="middle" y={sufijo ? 5 : 7} fontSize="21" fontWeight="600" fill="currentColor" style={{ fontVariantNumeric: "tabular-nums" }}>{h}:{m}</text>
            {sufijo && <text textAnchor="middle" y="15" fontSize="6" fill="currentColor" opacity="0.7">{sufijo}</text>}
        </svg>
    );
}

export function RelojSalvapantallas({ reloj }: { reloj: RelojSalva }) {
    const d = useHora(reloj.segundos);
    if (!d || !reloj.visible) return null;
    const idioma = document.documentElement.lang || "es";
    const { h, m, s, sufijo } = partirHora(d, reloj.doceHoras);
    const lado = reloj.posicion.endsWith("izquierda") ? "left" : reloj.posicion.endsWith("derecha") ? "right" : "center";
    const estilo: CSSProperties = {
        color: reloj.color,
        opacity: reloj.opacidad,
        fontFamily: LETRAS[reloj.letra],
        fontSize: `${14 * reloj.tamano}cqmin`,
        textAlign: lado,
        alignItems: lado === "left" ? "flex-start" : lado === "right" ? "flex-end" : "center",
        textShadow: reloj.brillo ? "0 0 0.35em color-mix(in srgb, currentColor 45%, transparent), 0 0.02em 0.12em rgba(0,0,0,.45)" : "0 0.02em 0.1em rgba(0,0,0,.45)",
        fontVariantNumeric: "tabular-nums",
    };
    // Las palabras son español; en otro idioma se da la hora en cifras.
    const forma = reloj.estilo === "palabras" && !idioma.startsWith("es") ? "fino" : reloj.estilo;
    const seg = reloj.segundos ? <span style={{ fontSize: "0.42em", opacity: 0.7, marginLeft: "0.25em" }}>{s}</span> : null;
    const suf = sufijo ? <span style={{ fontSize: "0.24em", opacity: 0.75, marginLeft: "0.5em", letterSpacing: 0 }}>{sufijo}</span> : null;
    return (
        <div data-testid="reloj-salvapantallas" className="flex max-w-full flex-col leading-none" style={estilo}>
            <time dateTime={d.toISOString()} aria-label={`${h}:${m} ${sufijo}`.trim()}>
                {forma === "digital" && <span className="whitespace-nowrap font-bold tracking-tight">{h}:{m}{seg}{suf}</span>}
                {forma === "fino" && <span className="whitespace-nowrap" style={{ fontWeight: 200, letterSpacing: "0.04em" }}>{h}:{m}{seg}{suf}</span>}
                {forma === "apilado" && <span className="block font-bold" style={{ fontSize: "1.7em", lineHeight: 0.86 }}>{h}<br /><span style={{ opacity: 0.65 }}>{m}</span>{seg}{suf}</span>}
                {forma === "palabras" && <span className="block text-balance" style={{ fontSize: "0.62em", lineHeight: 1.15 }}>{horaEnPalabras(d)}</span>}
                {forma === "analogico" && <Agujas d={d} reloj={reloj} />}
                {forma === "orbital" && <Orbital d={d} reloj={reloj} />}
            </time>
            {reloj.fecha !== "ninguna" && <span style={{ fontSize: "0.24em", marginTop: "0.8em", opacity: 0.85, letterSpacing: "0.02em", lineHeight: 1.3 }}>{textoFecha(d, reloj.fecha, idioma)}</span>}
            {reloj.mensaje && <span className="max-w-[80cqw] break-words" style={{ fontSize: "0.2em", marginTop: "0.8em", opacity: 0.75, lineHeight: 1.4 }}>{reloj.mensaje}</span>}
        </div>
    );
}
