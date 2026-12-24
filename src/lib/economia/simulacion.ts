/**
 * Pruebas de resistencia de la reserva de Granos con precios reales o sorteados a partir de ellos.
 * Peor caso a propósito: cada Grano gastado sale de la reserva por su valor completo.
 */
import { factorCobertura, referencia, type ReglasGrano } from "./motor";

export interface OpcionesReserva {
  reglas: Pick<ReglasGrano, "respaldo" | "colchon">;
  /** Parte de los Granos vivos que se gasta cada mes. */
  usoMes: number;
  caducaMeses: number;
  /** Parte de la reserva guardada en ingrediente ya comprado, que sube y baja con él. */
  enEspecie: number;
  vidaMedia: number;
  topeMes: number;
}
export const OPCIONES_RESERVA: OpcionesReserva = { reglas: { respaldo: 0.07, colchon: 0.15 }, usoMes: 0.15, caducaMeses: 12, enEspecie: 0.5, vidaMedia: 3, topeMes: 0.08 };

export interface ResultadoReserva { coberturaMinima: number; mesesPorDebajo: number; meses: number; reservaFinal: number; pagado: number; apartado: number }

/** `precios`: coste de un gramo mes a mes. Cada mes se dan 1.000 Granos. */
export function simularReserva(precios: number[], o: OpcionesReserva = OPCIONES_RESERVA): ResultadoReserva {
  if (precios.length < 2) throw new RangeError("Hacen falta al menos dos meses");
  let ref = precios[0], dinero = 0, especie = 0, coberturaMinima = Infinity, mesesPorDebajo = 0, pagado = 0, apartado = 0;
  const lotes: { mes: number; n: number }[] = [];
  precios.forEach((p, mes) => {
    if (mes > 0) ref = referencia(ref, p, o.vidaMedia, o.topeMes);
    while (lotes.length && mes - lotes[0].mes >= o.caducaMeses) lotes.shift();
    const v = o.reglas.respaldo * ref;
    const entra = 1000 * v * (1 + o.reglas.colchon);
    apartado += entra;
    dinero += entra * (1 - o.enEspecie);
    especie += (entra * o.enEspecie) / p;
    lotes.push({ mes, n: 1000 });
    const deuda = lotes.reduce((s, l) => s + l.n, 0) * v;
    const reserva = dinero + especie * p;
    const bruta = reserva / deuda;
    coberturaMinima = Math.min(coberturaMinima, bruta);
    if (bruta < 1) mesesPorDebajo++;
    const pago = deuda * o.usoMes * factorCobertura(reserva, deuda);
    const parte = pago / reserva;
    dinero *= 1 - parte; especie *= 1 - parte; pagado += pago;
    for (const l of lotes) l.n *= 1 - o.usoMes;
  });
  return { coberturaMinima, mesesPorDebajo, meses: precios.length, reservaFinal: dinero + especie * precios[precios.length - 1], pagado, apartado };
}

/** Azar repetible: la misma semilla da siempre los mismos caminos. */
export function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Camino nuevo juntando tramos de `bloque` meses de la historia real, para conservar sus rachas. */
export function sortearCamino(historia: number[], meses: number, rnd: () => number, bloque = 6): number[] {
  const cambios = historia.slice(1).map((p, i) => p / historia[i]);
  if (cambios.length < bloque) throw new RangeError("La historia es más corta que el tramo");
  const camino = [historia[historia.length - 1]];
  while (camino.length < meses) {
    const desde = Math.floor(rnd() * (cambios.length - bloque + 1));
    for (let k = 0; k < bloque && camino.length < meses; k++) camino.push(camino[camino.length - 1] * cambios[desde + k]);
  }
  return camino;
}

export interface Resumen { caminos: number; conFalta: number; coberturaP5: number; coberturaMediana: number }

export function monteCarlo(historia: number[], o: OpcionesReserva, caminos = 2000, meses = 60, semilla = 1224): Resumen {
  const rnd = azar(semilla);
  const minimos = Array.from({ length: caminos }, () => simularReserva(sortearCamino(historia, meses, rnd), o).coberturaMinima).sort((a, b) => a - b);
  return {
    caminos, conFalta: minimos.filter((m) => m < 1).length / caminos,
    coberturaP5: minimos[Math.floor(caminos * 0.05)], coberturaMediana: minimos[Math.floor(caminos / 2)],
  };
}
