/** La hora dicha en español, a cinco minutos vista (EST1222B). Puro. */
const HORAS = ["doce", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez", "once"];
const TRAMOS = ["en punto", "y cinco", "y diez", "y cuarto", "y veinte", "y veinticinco", "y media", "menos veinticinco", "menos veinte", "menos cuarto", "menos diez", "menos cinco"];

export interface HoraEnPalabras { inicio: string; hora: string; tramo: string; momento: string }

export function horaEnPalabras(h: number, m: number): HoraEnPalabras {
  const tramo = Math.round(m / 5) % 12;
  // De «menos veinticinco» en adelante ya se nombra la hora siguiente; a las :58 también.
  const hora24 = (h + (Math.round(m / 5) >= 7 ? 1 : 0)) % 24;
  const nombre = HORAS[hora24 % 12];
  const momento = hora24 < 6 ? "de la madrugada" : hora24 < 12 ? "de la mañana" : hora24 < 14 ? "del mediodía" : hora24 < 20 ? "de la tarde" : "de la noche";
  return { inicio: nombre === "una" ? "Es la" : "Son las", hora: nombre, tramo: TRAMOS[tramo], momento };
}
