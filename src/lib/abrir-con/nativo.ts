/*
 * abrir-con/nativo — los comandos de la app nativa para «Abrir con StarSeed OS» (ABR1223 · 2026-12-23).
 * Rust: native/src-tauri/src/archivos_abiertos.rs. contrato-rust.test.ts vigila que los tipos casen.
 * La página nunca pide un archivo por su ruta: solo por el id que la app le dio a lo que la persona abrió.
 */

import { aBytes, puenteNativo, type PuenteNativo } from "@/lib/nativa/puente";
import type { Resultado } from "@/lib/nativa/tipos";

export const COMANDO_LISTA = "archivos_abiertos_lista";
export const COMANDO_LEER = "archivos_abiertos_leer";
export const COMANDO_DESCARTAR = "archivos_abiertos_descartar";
export const COMANDO_ESTADO = "archivos_abiertos_estado";
export const COMANDO_MENU = "archivos_abiertos_menu";
export const EVENTO_ARCHIVOS = "starseed://archivos-abrir";
/** Tope de cada trozo en Rust. */
export const TROZO = 1024 * 1024;

/** Espejo de `ArchivoAbierto` (archivos_abiertos.rs). */
export interface ArchivoAbiertoNativo {
  id: string;
  nombre: string;
  ruta: string;
  bytes: number;
  recibido_ms: number;
  copia: boolean;
}

/** Espejo de `EstadoAbrirCon` (archivos_abiertos.rs). */
export interface EstadoAbrirCon {
  plataforma: string;
  activo: boolean;
  puesto: boolean;
  configurable: boolean;
  motivo: string | null;
}

export function abrirConNativo(p: PuenteNativo = puenteNativo()) {
  const leer = async (id: string, desde: number, largo: number): Promise<Resultado<Uint8Array>> => {
    const r = await p.llamar<unknown>(COMANDO_LEER, { id, desde, largo: Math.min(largo, TROZO) });
    if (!r.ok) return r;
    const b = aBytes(r.valor);
    return b ? { ok: true, valor: b } : { ok: false, motivo: "La app mandó el archivo en un formato que no entiendo." };
  };
  return {
    disponible: p.disponible,
    lista: (): Promise<Resultado<ArchivoAbiertoNativo[]>> => p.llamar(COMANDO_LISTA),
    leer,
    /** El archivo entero, trozo a trozo. Lanza con el motivo si la app no puede leerlo. */
    async archivo(a: ArchivoAbiertoNativo, tipo: string): Promise<File> {
      const partes: BlobPart[] = [];
      let desde = 0;
      for (;;) {
        const r = await leer(a.id, desde, TROZO);
        if (!r.ok) throw new Error(r.motivo);
        if (r.valor.length === 0) break;
        partes.push(r.valor as unknown as BlobPart);
        desde += r.valor.length;
      }
      if (desde < a.bytes) throw new Error("El archivo cambió o se cortó mientras se leía. Vuelve a abrirlo.");
      return new File(partes, a.nombre, { type: tipo });
    },
    descartar: (ids: string[]): Promise<Resultado<ArchivoAbiertoNativo[]>> => p.llamar(COMANDO_DESCARTAR, { ids }),
    estado: (): Promise<Resultado<EstadoAbrirCon>> => p.llamar(COMANDO_ESTADO),
    menu: (activo: boolean): Promise<Resultado<EstadoAbrirCon>> => p.llamar(COMANDO_MENU, { activo }),
    alLlegar: (cb: () => void) => p.escuchar(EVENTO_ARCHIVOS, () => cb()),
  };
}
