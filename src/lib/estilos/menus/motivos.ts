/**
 * Motivos del Menú StarSeed (EST1222B) — PURO. Cada motivo es una loseta SVG que se usa como MÁSCARA: el color lo
 * pone el acento del menú. Son dibujos propios y fijos; un estilo ajeno solo elige el nombre.
 */

import type { MotivoMenu } from "./modelo";

interface Loseta { ancho: number; alto: number; trazo: string; grosor?: number; relleno?: string }

const LOSETAS: Partial<Record<MotivoMenu, Loseta>> = {
  constelacion: {
    ancho: 240, alto: 200, grosor: 0.8,
    trazo: "M28 40L74 66L118 38L160 82L212 60M74 66L92 128L46 158M160 82L182 144L132 172L92 128",
    relleno: "M28 37l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM74 62l1.4 2.6L78 66l-2.6 1.4L74 70l-1.4-2.6L70 66l2.6-1.4zM118 35l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM160 77l1.6 3.4L165 82l-3.4 1.6L160 87l-1.6-3.4L155 82l3.4-1.6zM212 57l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM92 124l1.4 2.6L96 128l-2.6 1.4L92 132l-1.4-2.6L88 128l2.6-1.4zM46 155l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM182 141l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM132 169l1 2 2 1-2 1-1 2-1-2-2-1 2-1zM15 110h1.5v1.5H15zM205 112h1.5v1.5H205zM60 14h1.5v1.5H60zM140 128h1.5v1.5H140zM190 20h1.5v1.5H190z",
  },
  hojas: {
    ancho: 150, alto: 170, grosor: 1,
    trazo: "M20 78C20 48 44 26 74 22C76 54 54 78 20 78ZM20 78L58 38M96 160C92 134 106 110 134 100C142 128 126 154 96 160ZM96 160L124 116M44 150C30 142 24 126 30 110C46 116 54 134 44 150ZM44 150L34 122",
  },
  olas: {
    ancho: 160, alto: 60, grosor: 1.1,
    trazo: "M0 15C20 0 60 0 80 15S140 30 160 15M0 35C20 20 60 20 80 35S140 50 160 35M0 55C20 40 60 40 80 55S140 70 160 55",
  },
  rejilla: { ancho: 34, alto: 34, trazo: "M0 .5H34M.5 0V34" },
  flor: {
    ancho: 69.28, alto: 120, grosor: 0.8,
    trazo: "M34.64 0a40 40 0 1 0 .01 0M0 60a40 40 0 1 0 .01 0M69.28 60a40 40 0 1 0 .01 0M34.64-60a40 40 0 1 0 .01 0M0-20a40 40 0 1 0 .01 0M69.28-20a40 40 0 1 0 .01 0M34.64 40a40 40 0 1 0 .01 0M34.64-20a40 40 0 1 0 .01 0M0 20a40 40 0 1 0 .01 0M69.28 20a40 40 0 1 0 .01 0M34.64 100a40 40 0 1 0 .01 0",
  },
  tejido: { ancho: 48, alto: 48, grosor: 1.2, trazo: "M0 12L12 0L24 12L36 0L48 12M0 24L12 12L24 24L36 12L48 24M12 36h24M18 42h12M0 36h4M44 36h4" },
  renglones: { ancho: 60, alto: 28, trazo: "M0 27.5H60" },
  lineas: { ancho: 8, alto: 4, trazo: "M0 .5H8" },
  circuito: {
    ancho: 160, alto: 160, grosor: 1.1,
    trazo: "M0 30H44L62 48V96L80 114H160M98 0V34L120 56V160M0 128H34L48 142V160M62 66H20M120 86H150",
    relleno: "M20 63a3 3 0 1 0 .01 0M150 83a3 3 0 1 0 .01 0M80 111a3 3 0 1 0 .01 0M98 31a3 3 0 1 0 .01 0",
  },
  montanas: { ancho: 220, alto: 110, grosor: 1, trazo: "M0 100L46 44L70 72L112 18L158 78L182 52L220 100M34 59L46 66L56 56M98 36L112 44L128 38" },
  puntos: { ancho: 18, alto: 18, trazo: "", relleno: "M9 8a1 1 0 1 0 .01 0" },
  arcos: { ancho: 84, alto: 84, grosor: 1.2, trazo: "M6 84V48a36 36 0 0 1 72 0V84M20 84V48a22 22 0 0 1 44 0V84M33 84V48a9 9 0 0 1 18 0V84" },
  burbujas: { ancho: 170, alto: 190, grosor: 1, trazo: "M40 30a16 16 0 1 0 .01 0M118 12a7 7 0 1 0 .01 0M130 74a24 24 0 1 0 .01 0M52 112a9 9 0 1 0 .01 0M84 146a13 13 0 1 0 .01 0M18 90a4 4 0 1 0 .01 0M150 150a5 5 0 1 0 .01 0" },
  rombos: { ancho: 56, alto: 96, grosor: 0.8, trazo: "M28 0L56 48L28 96L0 48ZM28 22L43 48L28 74L13 48Z" },
};

/** `url("data:…")` de la loseta, o `null` si el motivo no lleva dibujo (ninguno, aurora). */
export function mascaraMotivo(m: MotivoMenu): { url: string; tamano: string } | null {
  const l = LOSETAS[m];
  if (!l) return null;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${l.ancho}' height='${l.alto}' viewBox='0 0 ${l.ancho} ${l.alto}'>`
    + (l.trazo ? `<path d='${l.trazo}' fill='none' stroke='#000' stroke-width='${l.grosor ?? 1}'/>` : "")
    + (l.relleno ? `<path d='${l.relleno}'/>` : "") + "</svg>";
  return { url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, tamano: `${l.ancho}px ${l.alto}px` };
}
