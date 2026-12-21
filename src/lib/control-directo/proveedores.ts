/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 *
 * Tabla unificada de proveedores y eslabones del planificador para el control directo.
 */

import { VENDEDORES, type DestinoVendor } from "./planificador";

export interface MapeoProveedorFreefall {
  vendorFreefall: string;
  proveedorAstraura: string;
  vision: boolean;
  herramientas: boolean;
  local: boolean;
}

export const MAPEO_PROVEEDORES_FREEFALL: readonly MapeoProveedorFreefall[] = [
  { vendorFreefall: "ollama", proveedorAstraura: "ollama", vision: true, herramientas: true, local: true },
  { vendorFreefall: "lmstudio", proveedorAstraura: "openai-compatible", vision: true, herramientas: true, local: true },
  { vendorFreefall: "vllm", proveedorAstraura: "openai-compatible", vision: true, herramientas: true, local: true },
  { vendorFreefall: "bonsai", proveedorAstraura: "ollama", vision: true, herramientas: true, local: true },
  { vendorFreefall: "bitnet", proveedorAstraura: "astraura-158", vision: true, herramientas: true, local: true },
  { vendorFreefall: "starseed", proveedorAstraura: "astraura-158", vision: true, herramientas: true, local: false },
  { vendorFreefall: "astraura", proveedorAstraura: "astraura-158", vision: true, herramientas: true, local: false },
  { vendorFreefall: "starseed-privado", proveedorAstraura: "astraura-158-malla", vision: true, herramientas: true, local: true },
  { vendorFreefall: "openrouter", proveedorAstraura: "openrouter", vision: true, herramientas: true, local: false },
  { vendorFreefall: "gemini", proveedorAstraura: "google", vision: true, herramientas: true, local: false },
  { vendorFreefall: "google", proveedorAstraura: "google", vision: true, herramientas: true, local: false },
  { vendorFreefall: "groq", proveedorAstraura: "groq", vision: true, herramientas: true, local: false },
  { vendorFreefall: "nvidia", proveedorAstraura: "nvidia", vision: true, herramientas: true, local: false },
  { vendorFreefall: "anthropic", proveedorAstraura: "anthropic", vision: true, herramientas: true, local: false },
  { vendorFreefall: "claude", proveedorAstraura: "anthropic", vision: true, herramientas: true, local: false },
  { vendorFreefall: "openai", proveedorAstraura: "openai", vision: true, herramientas: true, local: false },
  { vendorFreefall: "deepseek", proveedorAstraura: "deepseek", vision: true, herramientas: true, local: false },
];

/**
 * Pregunta al almacén de claves por nombre (inyectable) si el proveedor tiene clave,
 * sin devolver ni guardar nunca el valor.
 */
export function tieneClaveProveedor(nombre: string, almacen: (k: string) => boolean | string | undefined | null): boolean {
  const res = almacen(nombre);
  return Boolean(res);
}

export interface EslabonCadenaConClaves {
  fuente: string;
  especs?: string[];
  local: boolean;
  externo: boolean;
}

/**
 * Quita eslabones externos sin clave y deja los locales y StarSeed.
 */
export function cadenaConClaves(
  cadena: readonly { fuente: string; especs?: string[] }[],
  tieneClave: (nombre: string) => boolean,
): readonly { fuente: string; especs?: string[] }[] {
  return cadena.filter((eslabon) => {
    if (eslabon.fuente === "local" || eslabon.fuente === "starseed-publico" || eslabon.fuente === "starseed-privado") {
      return true;
    }
    // Si es externo (gratis o pago), comprobamos si alguna espec o la fuente usa un proveedor con clave
    if (eslabon.fuente === "externo-gratis") {
      // Por defecto gratuito sin clave de pago requerida, pero verificamos si requiere openrouter/gemini/groq/nvidia
      return true;
    }
    if (eslabon.fuente === "externo-pago") {
      // Necesita clave de openai, anthropic, etc.
      if (!eslabon.especs || eslabon.especs.length === 0) return false;
      return eslabon.especs.some((spec) => {
        const vendor = spec.split(":")[0].trim().toLowerCase();
        return tieneClave(vendor);
      });
    }
    return false;
  });
}
