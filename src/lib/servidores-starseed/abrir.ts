/**
 * «Dónde ejecutar…» (contrato §5): las cinco opciones del clic derecho y el aviso que las abre. Puro.
 * Las dos que gastan salen apagadas con su motivo; ninguna envía nada a ningún sitio.
 */
import type { OpcionAbrir } from "@/lib/recursos/opciones-abrir";
import { puedeUsarse } from "./interruptores";

export const DESTINO_STARSEED = "servidor-starseed";

export type LugarEjecucion = "aqui" | "otra-neurona" | "refuerzo" | "servidor" | "automatico";
export interface OpcionLugar { id: LugarEjecucion; etiqueta: string; detalle: string; gasta: boolean; disponible: boolean; motivo?: string }

export function lugaresParaEjecutar(): OpcionLugar[] {
  const refuerzo = puedeUsarse("refuerzo"), servidor = puedeUsarse("abrir");
  return [
    { id: "aqui", etiqueta: "Aquí", detalle: "En este aparato.", gasta: false, disponible: true },
    { id: "otra-neurona", etiqueta: "En otra neurona mía", detalle: "En otro de tus aparatos, por la malla. Se elige en Red Mesh.", gasta: false, disponible: true },
    { id: "refuerzo", etiqueta: "Aquí, con refuerzo StarSeed", detalle: "La ventana y los archivos aquí; solo lo pesado en el servidor. Para programas que saben repartir su trabajo, como IA, vídeo o 3D.", gasta: true, disponible: refuerzo.ok, motivo: refuerzo.ok ? undefined : refuerzo.motivo },
    { id: "servidor", etiqueta: "En servidores StarSeed", detalle: "Todo en el servidor; la ventana llega transmitida y tu aparato no trabaja.", gasta: true, disponible: servidor.ok, motivo: servidor.ok ? undefined : servidor.motivo },
    { id: "automatico", etiqueta: "Automático", detalle: "Lo más rápido dentro del límite que fijes. Hoy elige siempre este aparato.", gasta: false, disponible: true },
  ];
}

/** La fila de StarSeed para el menú «Abrir en…», con la forma que ya usan las demás. */
export function filaServidorStarseed(): OpcionAbrir {
  const p = puedeUsarse("abrir");
  return { etiqueta: "En servidores StarSeed", modo: "transmitida", destino: DESTINO_STARSEED, disponible: p.ok, motivo: p.ok ? "Se transmite desde un servidor StarSeed" : "faltan los servidores StarSeed reales", recomendada: false };
}

export const EVENTO_DONDE_EJECUTAR = "starseed:donde-ejecutar";
export interface PeticionEjecutar { nombre: string; abrirAqui: () => void }

/** Abre la ventana «Dónde ejecutar…» desde cualquier menú. */
export function pedirDondeEjecutar(p: PeticionEjecutar): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<PeticionEjecutar>(EVENTO_DONDE_EJECUTAR, { detail: p }));
}
