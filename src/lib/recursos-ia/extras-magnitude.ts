/**
 * Modelos que Magnitude y llama.cpp comparten (REP1222A). Magnitude (github.com/magnitudedev/magnitude,
 * Apache-2.0) es un motor propio que lee GGUF y reparte un modelo entre la memoria de vídeo, la RAM y
 * el SSD de UNA máquina; llama.cpp ejecuta los mismos archivos y, con su RPC, los reparte entre varias.
 * Por eso el `runtime` es `llama-cpp`: el motor lo elige `planificarReparto` según lo que haya.
 *
 * Tamaños leídos de Hugging Face el 2026-12-22 (peso del archivo, no medido por StarSeed). PURO.
 */
import type { RequisitosModelo } from "./tipos";

/** API compatible con OpenAI que levanta `magnitude serve` (documentación del proyecto). */
export const MAGNITUDE_BASE = "http://127.0.0.1:10100/inference/v1";
/** Servidor de llama.cpp que StarSeed arranca para un modelo entero o repartido. */
export const LLAMA_BASE = "http://127.0.0.1:8796/v1";

const BASE = {
    capacidades: ["texto", "razon"] as RequisitosModelo["capacidades"],
    bits: 4 as const,
    formato: "gguf",
    runtime: "llama-cpp",
    almacenamiento: { modo: "mmap" as const, soloLocal: true },
    medios: ["nativo", "servidor"] as RequisitosModelo["medios"],
    licencia: "Apache-2.0",
    estado: "en-pruebas" as const,
    origen: "biblioteca" as const,
};

const NOTA = "Está en el catálogo de Magnitude y también corre con llama.cpp. Velocidad siempre estimada hasta medirla en cada nodo. ";

export const MODELOS_MAGNITUDE: RequisitosModelo[] = [
    {
        ...BASE,
        id: "qwen3.5-4b-q4",
        nombre: "Qwen 3.5 4B",
        familia: "Qwen/Qwen3.5",
        parametrosB: 4,
        disco: { gb: 2.99, verificado: true },
        ramMinGb: 6,
        upstream: "https://huggingface.co/unsloth/Qwen3.5-4B-MTP-GGUF",
        notas: `${NOTA}Variante UD-Q4_K_XL.`,
    },
    {
        ...BASE,
        id: "gemma-4-12b-qat-q4",
        nombre: "Gemma 4 12B QAT",
        familia: "google/gemma-4",
        parametrosB: 11.95,
        disco: { gb: 6.72, verificado: true },
        ramMinGb: 12,
        upstream: "https://huggingface.co/unsloth/gemma-4-12B-it-qat-GGUF",
        notas: `${NOTA}Variante UD-Q4_K_XL.`,
    },
    {
        ...BASE,
        id: "qwen3.6-35b-a3b-q4",
        nombre: "Qwen 3.6 35B-A3B",
        familia: "Qwen/Qwen3.6",
        parametrosB: 35,
        activosB: 3,
        disco: { gb: 22.85, verificado: true },
        ramMinGb: 8,
        almacenamiento: { modo: "streaming-ssd", lecturaMinMBs: 500, soloLocal: true },
        upstream: "https://huggingface.co/unsloth/Qwen3.6-35B-A3B-MTP-GGUF",
        notas: `${NOTA}Variante UD-Q4_K_XL. De expertos: activa unos 3.000 millones de parámetros por palabra, así que Magnitude puede dejar el resto en un SSD rápido.`,
    },
];
