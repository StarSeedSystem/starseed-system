/**
 * Imágenes locales de Astraura · MODELOS DE DISEÑO Y DE AMPLIACIÓN. Contrato: architecture/astraura-imagenes.md §2.
 *
 * Lista APARTE de `MODELOS_IMAGEN`: el instalador y Recursos de IA recorren aquella y no deben ofrecer lo que el OS
 * todavía no sabe instalar. El plan sí la usa: una neurona que ya lo tenga en marcha recibe el trabajo. PURO.
 */
import type { ModeloImagen } from "./modelos";

/**
 * Ming-Image (MIT): carteles, portadas, infografías y fondos transparentes. Va por su propio programa, en una neurona
 * con NVIDIA que publique el motor «ming-image» y atienda `POST /imagen` como las demás.
 */
export const MODELOS_DISENO: readonly ModeloImagen[] = [
  {
    id: "ming-image", nombre: "Ming-Image", gama: "alta", vramGB: 16, ramGB: 0, motores: ["ming-image"],
    licencia: "MIT", uso: "libre", gated: false, pasos: 30, resolucion: 1024,
    capacidades: ["texto-a-imagen", "texto-legible", "transparencia"], hf: "inclusionAI", codigo: "https://github.com/inclusionAI/Ming-Image",
    nota: "Solo con GPU NVIDIA (CUDA), de 12 a 16 GB. Modelo de 6 000 millones de parámetros: unos 12 GB a 16 bits, calculado, más lo que pida su codificador. Sin comprobar en la fuente: el repositorio exacto de los pesos (el enlace lleva a la página del autor), si pide aceptar términos, los pasos y la resolución. Separar un diseño en capas aún no está conectado.",
  },
];

/**
 * AMPLIAR una imagen que ya existe (más resolución), con el motor de Upscayl instalado en la neurona (AGPL-3.0: se
 * usa como programa aparte, sin copiar su código). En orden de preferencia: los de Upscayl 2.15 y, detrás, los
 * nombres de versiones anteriores. Sus modelos de uso no comercial (remacri, ultrasharp…) no se eligen nunca solos.
 */
export type TipoAmpliar = "foto" | "dibujo";
const MODELOS_AMPLIAR: Record<TipoAmpliar, readonly string[]> = {
  foto: ["upscayl-standard-4x", "high-fidelity-4x", "upscayl-lite-4x", "realesrgan-x4plus"],
  dibujo: ["digital-art-4x", "realesrgan-x4plus-anime"],
};

/** El mejor modelo instalado para ese tipo; un dibujo sin su modelo usa el de fotos. Null si no hay ninguno apto. */
export function elegirModeloAmpliar(instalados: readonly string[], tipo: TipoAmpliar): string | null {
  const orden = tipo === "dibujo" ? [...MODELOS_AMPLIAR.dibujo, ...MODELOS_AMPLIAR.foto] : MODELOS_AMPLIAR.foto;
  return orden.find((m) => instalados.includes(m)) ?? null;
}
