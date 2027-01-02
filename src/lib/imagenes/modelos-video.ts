/**
 * Vídeo local · CATÁLOGO Y ELECCIÓN DE APARATO (Wan2.2, REP-wan-video-wan2-2). PURO.
 *
 * Lista APARTE de `MODELOS_IMAGEN`: el plan de imágenes y el instalador recorren aquella y no deben ofrecer
 * un modelo de vídeo para hacer una foto. Verificado el 2027-01-02 en los README y plantillas de GitHub de
 * Wan-Video/Wan2.2 y Comfy-Org. Solo entra lo que el OS sabe ejecutar: las variantes de 14B (texto, imagen,
 * voz y animación de personajes) piden 80 GB de VRAM con su programa oficial y no se ofrecen todavía.
 */
import type { UsoLicencia } from "@/lib/avatares/adn/adn";

export interface ArchivoModelo { carpeta: "diffusion_models" | "text_encoders" | "vae"; nombre: string; gb: number; url: string }
export interface TamanoVideo { ancho: number; alto: number }
export interface ModeloVideo {
  id: string; nombre: string; licencia: string; uso: UsoLicencia; hf: string; codigo: string;
  /** VRAM mínima (ComfyUI pasa a la RAM lo que no cabe) y la que hace falta para 720p. */
  vramMinGB: number; vram720GB: number;
  /** Memoria unificada mínima en una Mac (orientativa, sin medir). */
  macMinGB: number;
  fps: number; segundosMax: number;
  archivos: readonly ArchivoModelo[];
}

const HF_WAN22 = "https://huggingface.co/Comfy-Org/Wan_2.2_ComfyUI_Repackaged/resolve/main/split_files";
const HF_WAN21 = "https://huggingface.co/Comfy-Org/Wan_2.1_ComfyUI_repackaged/resolve/main/split_files";

export const WAN22_5B: ModeloVideo = {
  id: "wan2.2-ti2v-5b", nombre: "Wan2.2 TI2V 5B", licencia: "Apache-2.0", uso: "libre",
  hf: "Wan-AI/Wan2.2-TI2V-5B", codigo: "https://github.com/Wan-Video/Wan2.2",
  vramMinGB: 8, vram720GB: 24, macMinGB: 32, fps: 24, segundosMax: 5,
  archivos: [
    { carpeta: "diffusion_models", nombre: "wan2.2_ti2v_5B_fp16.safetensors", gb: 9.31, url: `${HF_WAN22}/diffusion_models/wan2.2_ti2v_5B_fp16.safetensors` },
    { carpeta: "text_encoders", nombre: "umt5_xxl_fp8_e4m3fn_scaled.safetensors", gb: 6.27, url: `${HF_WAN21}/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors` },
    { carpeta: "vae", nombre: "wan2.2_vae.safetensors", gb: 1.31, url: `${HF_WAN22}/vae/wan2.2_vae.safetensors` },
  ],
};

/** Lo que se sabe de un ComfyUI que ha contestado. `faltan`: archivos del modelo que no tiene. */
export interface AparatoVideo { url: string; nombre: string; tipo: string | null; vramGB: number | null; faltan: readonly ArchivoModelo[] }
export type EleccionVideo =
  | { ok: true; aparato: AparatoVideo; tamano: TamanoVideo }
  | { ok: false; motivo: string; descargar?: readonly ArchivoModelo[] };

/** Elige el aparato: el primero de la lista (de más cerca a más lejos) que puede con 720p; si no, el primero que puede en pequeño. PURO. */
export function elegirAparatoVideo(aparatos: readonly AparatoVideo[], vertical = false, m: ModeloVideo = WAN22_5B): EleccionVideo {
  if (!aparatos.length) return {
    ok: false,
    motivo: `Para generar vídeo hace falta ComfyUI encendido en un aparato tuyo con tarjeta gráfica (NVIDIA con ${m.vramMinGB} GB o más). No contesta ninguno, ni en este aparato ni en tus servidores. Ábrelo con la opción «--enable-cors-header» y escribe su dirección en «Endpoint ComfyUI».`,
  };
  // La VRAM declarada llega algo por debajo de la nominal (una de 24 GB informa 23,6): se admite un 5 % menos.
  const llega = (a: AparatoVideo, gb: number) => a.vramGB !== null && a.vramGB >= gb * 0.95;
  const capaces = aparatos.filter((a) => (a.tipo === "mps" ? llega(a, m.macMinGB) : a.tipo !== "cpu" && llega(a, m.vramMinGB)));
  if (!capaces.length) return {
    ok: false,
    motivo: `${m.nombre} no cabe en ${aparatos.map((a) => `${a.nombre} (${a.tipo === "cpu" ? "sin tarjeta gráfica" : a.vramGB === null ? "memoria desconocida" : `${Math.round(a.vramGB)} GB`})`).join(" ni en ")}. Pide ${m.vramMinGB} GB de memoria gráfica, o una Mac con ${m.macMinGB} GB.`,
  };
  const listos = capaces.filter((a) => !a.faltan.length);
  if (!listos.length) {
    const a = capaces[0], gb = a.faltan.reduce((t, f) => t + f.gb, 0);
    return {
      ok: false, descargar: a.faltan,
      motivo: `${a.nombre} puede generar vídeo, pero le falta ${m.nombre}: ${gb.toFixed(1).replace(".", ",")} GB por descargar en la carpeta «models» de ComfyUI. No se descarga nada hasta que tú lo hagas.`,
    };
  }
  const grande = listos.find((a) => a.tipo !== "mps" && llega(a, m.vram720GB));
  const [largo, corto] = grande ? [1280, 704] : [832, 480];
  return { ok: true, aparato: grande ?? listos[0], tamano: vertical ? { ancho: corto, alto: largo } : { ancho: largo, alto: corto } };
}
