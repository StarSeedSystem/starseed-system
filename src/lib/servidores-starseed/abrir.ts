/**
 * «Dónde ejecutar…» (contrato §5): las cinco opciones del clic derecho y el aviso que las abre. Puro.
 * Las dos que gastan salen apagadas con su motivo; ninguna envía nada a ningún sitio.
 */
import type { OpcionAbrir } from "@/lib/recursos/opciones-abrir";
import { puedeUsarse, type Permiso } from "./interruptores";

/** Lo que un nodo sin pantalla sabe ejecutar, por su extensión. */
export const INTERPRETE: Readonly<Record<string, string>> = { py: "python3", js: "node", mjs: "node", cjs: "node", sh: "bash" };
export const extension = (nombre: string): string => (/\.([a-z0-9]+)$/i.exec(nombre)?.[1] ?? "").toLowerCase();
export const sePuedeEjecutar = (nombre: string): boolean => Object.hasOwn(INTERPRETE, extension(nombre));

export const DESTINO_STARSEED = "servidor-starseed";

export type LugarEjecucion = "aqui" | "otra-neurona" | "refuerzo" | "servidor" | "automatico";
export interface OpcionLugar { id: LugarEjecucion; etiqueta: string; detalle: string; gasta: boolean; disponible: boolean; motivo?: string }

/** `conNodo`: esta cuenta ya usa un nodo StarSeed; entonces depende de lo que se quiera ejecutar. */
export function lugaresParaEjecutar(conNodo?: { archivo?: string }): OpcionLugar[] {
  const refuerzo: Permiso = conNodo ? { ok: false, motivo: "El nodo de prueba no tiene GPU ni capacidad para repartir trabajo." } : puedeUsarse("refuerzo");
  const servidor: Permiso = !conNodo ? puedeUsarse("abrir")
    : conNodo.archivo && sePuedeEjecutar(conNodo.archivo) ? { ok: true }
    : { ok: false, motivo: "El nodo de prueba ejecuta programas .py, .js y .sh; todavía no transmite ventanas." };
  return [
    { id: "aqui", etiqueta: "Aquí", detalle: "En este aparato.", gasta: false, disponible: true },
    { id: "otra-neurona", etiqueta: "En otra neurona mía", detalle: "En otro de tus aparatos, por la malla. Se elige en Red Mesh.", gasta: false, disponible: true },
    { id: "refuerzo", etiqueta: "Aquí, con refuerzo StarSeed", detalle: "La ventana y los archivos aquí; solo lo pesado en el servidor. Para programas que saben repartir su trabajo, como IA, vídeo o 3D.", gasta: true, disponible: refuerzo.ok, motivo: refuerzo.ok ? undefined : refuerzo.motivo },
    { id: "servidor", etiqueta: "En servidores StarSeed", detalle: servidor.ok ? "Se ejecuta en tu neurona virtual y aquí ves el resultado." : "Todo en el servidor; la ventana llega transmitida y tu aparato no trabaja.", gasta: true, disponible: servidor.ok, motivo: servidor.ok ? undefined : servidor.motivo },
    { id: "automatico", etiqueta: "Automático", detalle: "Lo más rápido dentro del límite que fijes. Hoy elige siempre este aparato.", gasta: false, disponible: true },
  ];
}

/** La fila de StarSeed para el menú «Abrir en…», con la forma que ya usan las demás. */
export function filaServidorStarseed(conNodo = false): OpcionAbrir {
  const p = puedeUsarse("abrir");
  return { etiqueta: "En servidores StarSeed", modo: "transmitida", destino: DESTINO_STARSEED, disponible: p.ok, motivo: p.ok ? "Se transmite desde un servidor StarSeed" : conNodo ? "el nodo de prueba todavía no transmite ventanas" : "faltan los servidores StarSeed reales", recomendada: false };
}

export const EVENTO_DONDE_EJECUTAR = "starseed:donde-ejecutar";
/** `archivo`: cómo leer su contenido, si lo que se abre es un archivo. Sin él no se puede llevar al servidor. */
export interface PeticionEjecutar { nombre: string; abrirAqui: () => void; archivo?: ArchivoEjecutar }
export interface ArchivoEjecutar { nombre: string; leer: () => Promise<Blob> }

const descodificar = (t: string): string => { try { return decodeURIComponent(t); } catch { return t; } };

/** El archivo de un elemento con dirección o con texto guardado; undefined si no hay contenido que llevar. */
export function archivoDe(nombre: string, url?: string, texto?: string): ArchivoEjecutar | undefined {
  if (texto && !url) return { nombre, leer: async () => new Blob([texto], { type: "text/plain" }) };
  if (!url || !/^(https?:|blob:|data:|\/(?!\/))/.test(url)) return undefined;
  // El nombre visible puede no llevar extensión; la dirección, sí.
  const deUrl = /^https?:|^\//.test(url) ? descodificar(url.split(/[?#]/)[0].split("/").pop() ?? "") : "";
  const final = /\.[a-z0-9]{1,5}$/i.test(nombre) || !/\.[a-z0-9]{1,5}$/i.test(deUrl) ? nombre : deUrl;
  return {
    nombre: final,
    leer: async () => {
      const r = await fetch(url, { credentials: url.startsWith("/") ? "same-origin" : "omit" }).catch(() => null);
      if (!r?.ok) throw new Error("No se pudo leer el archivo desde este aparato.");
      return r.blob();
    },
  };
}

/** Abre la ventana «Dónde ejecutar…» desde cualquier menú. */
export function pedirDondeEjecutar(p: PeticionEjecutar): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent<PeticionEjecutar>(EVENTO_DONDE_EJECUTAR, { detail: p }));
}
