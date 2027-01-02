/** Programas que ejecutan los modelos de imagen (IMG1011). `modelos.ts` los reexporta: impórtalos de allí. PURO. */
export const MOTORES_IMG = ["sdcpp", "comfyui", "diffusers", "onnx-web", "a1111-forge", "ming-image"] as const;
export type MotorImg = (typeof MOTORES_IMG)[number];

export interface InfoMotorImg { nombre: string; licencia: string; corre: string; fuente: string; nota?: string }

/** Programas que ejecutan los modelos. stable-diffusion.cpp es la base universal: CPU, Metal, CUDA, Vulkan… */
export const MOTORES: Record<MotorImg, InfoMotorImg> = {
  sdcpp: {
    nombre: "stable-diffusion.cpp", licencia: "MIT", corre: "CPU, Metal (Mac), CUDA, Vulkan, OpenCL, SYCL; pesos GGUF cuantizados",
    fuente: "https://github.com/leejet/stable-diffusion.cpp",
    nota: "Base universal: corre hasta en la A1 (CPU) y en una Mac de 8 GB con modelos pequeños. Su modo RPC (repartir el cálculo entre máquinas) es experimental y SIN autenticación: solo dentro de la malla privada.",
  },
  comfyui: {
    nombre: "ComfyUI", licencia: "GPL-3.0", corre: "NVIDIA, AMD, Intel, Apple Silicon; desde 4 GB de VRAM + 8 GB de RAM con streaming de pesos",
    fuente: "https://github.com/Comfy-Org/ComfyUI", nota: "API local para flujos; el más completo para NVIDIA. Canónica del repo (la URL antigua redirige aquí).",
  },
  diffusers: { nombre: "Diffusers (Hugging Face)", licencia: "Apache-2.0", corre: "PyTorch: NVIDIA, Apple (MPS) y CPU", fuente: "https://github.com/huggingface/diffusers" },
  "onnx-web": {
    nombre: "ONNX Runtime Web + WebGPU", licencia: "MIT", corre: "En la pestaña del navegador con WebGPU, sin instalar nada",
    fuente: "https://github.com/microsoft/onnxruntime-inference-examples/tree/main/js/sd-turbo",
  },
  "a1111-forge": {
    nombre: "SD WebUI Forge (API de AUTOMATIC1111)", licencia: "AGPL-3.0", corre: "NVIDIA sobre todo",
    fuente: "https://github.com/lllyasviel/stable-diffusion-webui-forge",
    nota: "Su tabla de estado se actualizó por última vez en 2024: solo compatibilidad con quien ya lo tenga (el OS ya habla su API).",
  },
  "ming-image": { nombre: "Ming-Image (su propio programa)", licencia: "MIT", corre: "PyTorch con CUDA: solo NVIDIA", fuente: "https://github.com/inclusionAI/Ming-Image" },
};
