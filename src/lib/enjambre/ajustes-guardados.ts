import type { AjustesEnjambre } from "./politica";
import { AJUSTES_ENJAMBRE_POR_DEFECTO, CLAVE_AJUSTES_ENJAMBRE, interpretarAjustesEnjambre } from "./politica";

export interface AlmacenTexto {
  leer(k: string): string | null;
  escribir(k: string, v: string): void;
}

export function cargarAjustes(a: AlmacenTexto): AjustesEnjambre {
  try {
    const raw = a.leer(CLAVE_AJUSTES_ENJAMBRE);
    return interpretarAjustesEnjambre(raw ? JSON.parse(raw) : null);
  } catch {
    return interpretarAjustesEnjambre(null);
  }
}

export function guardarAjustes(a: AlmacenTexto, ajustes: unknown): AjustesEnjambre {
  const interpretados = interpretarAjustesEnjambre(ajustes);
  try {
    a.escribir(CLAVE_AJUSTES_ENJAMBRE, JSON.stringify(interpretados));
  } catch {
    /* error silencioso */
  }
  return interpretados;
}

export function cambiarAjuste<K extends keyof AjustesEnjambre>(
  a: AlmacenTexto,
  clave: K,
  valor: AjustesEnjambre[K],
): AjustesEnjambre {
  const ajustes = cargarAjustes(a);
  ajustes[clave] = valor;
  return guardarAjustes(a, ajustes);
}

export function restablecerAjustes(a: AlmacenTexto): AjustesEnjambre {
  return guardarAjustes(a, AJUSTES_ENJAMBRE_POR_DEFECTO);
}

export function resumenAjustes(aj: AjustesEnjambre): string[] {
  const resumen: string[] = [];
  if (aj.rol === "sembradora-fija") resumen.push("Sembradora fija");
  else if (aj.rol === "sembradora-ocasional") resumen.push("Sembradora ocasional");
  else if (aj.rol === "solo-recolectar") resumen.push("Solo recolectar");
  
  if (aj.sembrarMisNeuronas) resumen.push("Sembrar a mis neuronas");
  if (aj.sembrarGrupos) resumen.push("Sembrar a grupos");
  if (aj.sembrarPublico) resumen.push("Sembrar público");
  if (aj.relevoCiego) resumen.push("Relé ciego activado");
  
  resumen.push(`Subida máxima: ${aj.maxSubidas} a la vez`);
  if (!aj.usarRedMedida) resumen.push("Solo Wi-Fi");
  
  return resumen;
}
