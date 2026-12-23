/*
 * Programas de otros sistemas (CMP1223A) · puente con la app nativa (native/src-tauri/src/compat.rs).
 * Nunca lanza. En la web no hay motores nativos.
 */

import { conAccesoEquipo } from "@/lib/nativa/acceso-equipo";
import { puenteNativo } from "@/lib/nativa/puente";
import type { ArchivoCompat, IdMotor, ResultadoAbrir, SistemaCompat } from "./tipos";

export const COMANDOS_COMPAT = { estado: "compat_estado", abrir: "compat_abrir", parar: "compat_parar" } as const;
export const EVENTO_COMPAT_SALIDA = "starseed://compat-salida";

/** Igual que en Rust (`EstadoCompat`). */
export interface EstadoCompat {
  sistema: string;
  arquitectura: string;
  motores: { id: string; instalado: boolean; aislado: boolean }[];
}

interface ResultadoCompat {
  codigo: number | null;
  salida: string;
  parado: boolean;
  cambiados: { ruta: string; nombre: string }[];
}

/** Lo que hay instalado, o null en la web y en las versiones de la app que aún no lo traen. */
export async function estadoNativo(): Promise<EstadoCompat | null> {
  const p = puenteNativo();
  if (!p.disponible) return null;
  const r = await p.llamar<EstadoCompat>(COMANDOS_COMPAT.estado);
  return r.ok ? r.valor : null;
}

/** Sistema en el que corre esta página. */
export function sistemaDelAparato(nav: { userAgent: string; maxTouchPoints?: number } | undefined = globalThis.navigator): SistemaCompat {
  const ua = nav?.userAgent ?? "";
  if (/Android/i.test(ua)) return "android";
  // iPadOS se presenta como un Mac, pero con pantalla táctil.
  if (/iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && (nav?.maxTouchPoints ?? 0) > 1)) return "ios";
  if (/Macintosh|Mac OS X/i.test(ua)) return "macos";
  if (/Windows/i.test(ua)) return "windows";
  if (/Linux|X11/i.test(ua)) return "linux";
  return "web";
}

async function enBase64(b: Blob): Promise<string> {
  const u = new Uint8Array(await b.arrayBuffer());
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}

export async function abrirConNativo(motor: IdMotor, a: ArchivoCompat): Promise<ResultadoAbrir> {
  const p = puenteNativo();
  if (!p.disponible) return { ok: false, motivo: "Esta forma solo funciona en la app de StarSeed OS para ordenador." };
  if (!a.ruta && !a.blob) return { ok: false, motivo: "Falta el archivo." };
  // Una imagen de sistema pesa demasiado para mandarla como datos: la app pide señalarla en el selector del aparato.
  const datos = a.ruta || motor === "qemu" || motor === "boxcraft" ? undefined : await enBase64(a.blob as Blob);
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const r = await conAccesoEquipo<ResultadoCompat>(p.llamar, "abrir programas de otros sistemas", () =>
    p.llamar<ResultadoCompat>(COMANDOS_COMPAT.abrir, { id, motor, nombre: a.nombre, ruta: a.ruta ?? null, datos: datos ?? null }));
  if (!r.ok) return { ok: false, motivo: r.motivo };
  const { codigo, salida, parado, cambiados } = r.valor;
  const texto = salida.trim();
  const lista: ArchivoCompat[] = cambiados.map((c) => ({ ruta: c.ruta, nombre: c.nombre }));
  return {
    ok: !parado && codigo === 0,
    motivo: parado ? "Se paró el programa." : texto ? texto.slice(-4000) : codigo === 0 ? undefined : `El programa terminó con un error (código ${codigo ?? "desconocido"}).`,
    ...(lista.length ? { cambiado: lista.find((x) => x.nombre === a.nombre) ?? lista[0], cambiados: lista } : {}),
  };
}
