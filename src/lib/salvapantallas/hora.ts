/** Textos del reloj del salvapantallas (SAL1224). Puro. */

const HORAS = ["doce", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once"];
const PASOS = ["en punto", "y cinco", "y diez", "y cuarto", "y veinte", "y veinticinco", "y media", "menos veinticinco", "menos veinte", "menos cuarto", "menos diez", "menos cinco"];

/** La hora dicha como se habla, redondeada a cinco minutos: «Son las diez y cuarto». */
export function horaEnPalabras(d: Date): string {
    const cincos = Math.round(d.getMinutes() / 5);
    const hora = (d.getHours() + (cincos > 6 ? 1 : 0)) % 12;
    return `${hora === 1 ? "Es la" : "Son las"} ${HORAS[hora]} ${PASOS[cincos % 12]}`;
}

export interface HoraPartida { h: string; m: string; s: string; sufijo: string }

export function partirHora(d: Date, doceHoras: boolean): HoraPartida {
    const dos = (n: number) => String(n).padStart(2, "0");
    const h = d.getHours();
    return { h: doceHoras ? String(h % 12 || 12) : dos(h), m: dos(d.getMinutes()), s: dos(d.getSeconds()), sufijo: doceHoras ? (h < 12 ? "a. m." : "p. m.") : "" };
}

export function textoFecha(d: Date, modo: "corta" | "larga", idioma: string): string {
    const opciones: Intl.DateTimeFormatOptions = modo === "larga" ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" };
    let t: string;
    try { t = d.toLocaleDateString(idioma, opciones); } catch { t = d.toLocaleDateString("es", opciones); }
    return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Pequeño desplazamiento del reloj, distinto cada minuto, para no marcar la pantalla. En centésimas del lado corto. */
export function desvio(minuto: number): { x: number; y: number } {
    const a = minuto * 2.399963, r = 0.6 + ((minuto * 7) % 10) / 7;
    return { x: Math.cos(a) * r, y: Math.sin(a) * r };
}
