/**
 * Del diseño del Centro de Creación al tema del OS. El motor de temas quiere las variables SIN «--» y los colores como
 * «270 80% 60%»; los diseños antiguos guardaban «--background: hsl(0 0% 100%)» y al aplicarlos no cambiaba nada.
 */
import { applyTheme, saveCustomTheme, type ThemePack } from "@/lib/design/theme-engine";
import type { DisenoCreacion } from "./disenos-almacen";

export interface ColorDiseno { variable: string; nombre: string; porDefecto: string }

/** Lo que se edita de un diseño, con los colores del tema actual del OS como punto de partida. */
export const COLORES_DISENO: readonly ColorDiseno[] = [
    { variable: "background", nombre: "Fondo", porDefecto: "230 35% 7%" },
    { variable: "foreground", nombre: "Texto", porDefecto: "0 0% 96%" },
    { variable: "card", nombre: "Tarjetas", porDefecto: "230 30% 12%" },
    { variable: "primary", nombre: "Color principal", porDefecto: "160 84% 45%" },
    { variable: "accent", nombre: "Acento", porDefecto: "265 80% 65%" },
];

const HSL = /^(?:hsla?\()?\s*(-?[\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%\s*\)?$/i;

/** «#rrggbb» → «h s% l%». Null si no es un color de seis cifras. */
export function hexAHsl(hex: string): string | null {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
    if (!m) return null;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return `${Math.round(h * 600) / 10} ${Math.round(s * 1000) / 10}% ${Math.round(l * 1000) / 10}%`;
}

/** «h s% l%» o «hsl(…)» → «#rrggbb» (lo que entiende el selector de color). Null si no es HSL. */
export function hslAHex(valor: string): string | null {
    const m = HSL.exec(valor.trim());
    if (!m) return null;
    const h = ((Number(m[1]) % 360) + 360) % 360, s = Number(m[2]) / 100, l = Number(m[3]) / 100;
    const a = s * Math.min(l, 1 - l);
    const canal = (n: number) => {
        const k = (n + h / 30) % 12;
        return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, "0");
    };
    return `#${canal(0)}${canal(8)}${canal(4)}`;
}

/** Nombres sin «--» y colores como tripletes; lo demás (radios, medidas) pasa tal cual. */
export function normalizarVars(vars: Record<string, string>): Record<string, string> {
    return Object.fromEntries(Object.entries(vars).map(([k, v]) => {
        const m = HSL.exec(v.trim());
        return [k.replace(/^--/, ""), m ? `${m[1]} ${m[2]}% ${m[3]}%` : v];
    }));
}

/** Colores de arranque de un diseño nuevo. */
export function varsIniciales(): Record<string, string> {
    return Object.fromEntries(COLORES_DISENO.map((c) => [c.variable, c.porDefecto]));
}

export function temaDeDiseno(d: Pick<DisenoCreacion, "id" | "nombre" | "descripcion" | "tokens">): ThemePack {
    const vars = normalizarVars(d.tokens.vars);
    const colores = Object.values(vars).map(hslAHex).filter((c): c is string => c !== null);
    return {
        id: `diseno-${d.id}`, name: d.nombre, description: d.descripcion, style: "propio",
        modes: { auto: { vars } }, preview: { colors: colores.slice(0, 5), emojiFree: true },
    };
}

/** Aplica el diseño a todo el OS como tema propio: sigue puesto al recargar y se quita desde Apariencia. */
export function aplicarDisenoComoTema(d: Pick<DisenoCreacion, "id" | "nombre" | "descripcion" | "tokens">): boolean {
    const tema = temaDeDiseno(d);
    saveCustomTheme(tema);
    return applyTheme(tema.id);
}
