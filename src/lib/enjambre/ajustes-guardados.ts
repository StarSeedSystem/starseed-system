/**
 * ajustes-guardados — persistencia de ajustes del enjambre (fase E3 de enjambre-datos.md §15).
 * Módulo puro: sin red, sin disco, sin Node. Usa almacén inyectable.
 */

import { interpretarAjustesEnjambre, AJUSTES_ENJAMBRE_POR_DEFECTO, type AjustesEnjambre } from "./politica";

export const CLAVE_AJUSTES_ENJAMBRE = "starseed.enjambre.v1" as const;

export interface AlmacenTexto {
  leer(k: string): string | null;
  escribir(k: string, v: string): void;
}

export function cargarAjustes(a: AlmacenTexto): AjustesEnjambre {
  let raw: string | null;
  try {
    raw = a.leer(CLAVE_AJUSTES_ENJAMBRE);
  } catch {
    raw = null;
  }
  if (!raw) return { ...AJUSTES_ENJAMBRE_POR_DEFECTO, topeDiaMiB: { ...AJUSTES_ENJAMBRE_POR_DEFECTO.topeDiaMiB }, cuotaMiB: { ...AJUSTES_ENJAMBRE_POR_DEFECTO.cuotaMiB } };
  try {
    const parsed = JSON.parse(raw);
    return interpretarAjustesEnjambre(parsed);
  } catch {
    return { ...AJUSTES_ENJAMBRE_POR_DEFECTO, topeDiaMiB: { ...AJUSTES_ENJAMBRE_POR_DEFECTO.topeDiaMiB }, cuotaMiB: { ...AJUSTES_ENJAMBRE_POR_DEFECTO.cuotaMiB } };
  }
}

export function guardarAjustes(a: AlmacenTexto, ajustes: unknown): AjustesEnjambre {
  const interpretado = interpretarAjustesEnjambre(ajustes);
  try {
    a.escribir(CLAVE_AJUSTES_ENJAMBRE, JSON.stringify(interpretado));
  } catch {
    /* silencioso: degradación controlada */
  }
  return interpretado;
}

export function cambiarAjuste<K extends keyof AjustesEnjambre>(a: AlmacenTexto, clave: K, valor: AjustesEnjambre[K]): AjustesEnjambre {
  const actual = cargarAjustes(a);
  const modificado = { ...actual, [clave]: valor } as AjustesEnjambre;
  return guardarAjustes(a, modificado);
}

export function restablecerAjustes(a: AlmacenTexto): AjustesEnjambre {
  const defaults = { ...AJUSTES_ENJAMBRE_POR_DEFECTO, topeDiaMiB: { ...AJUSTES_ENJAMBRE_POR_DEFECTO.topeDiaMiB }, cuotaMiB: { ...AJUSTES_ENJAMBRE_POR_DEFECTO.cuotaMiB } };
  try {
    a.escribir(CLAVE_AJUSTES_ENJAMBRE, JSON.stringify(defaults));
  } catch {
    /* silencioso */
  }
  return defaults;
}

export function resumenAjustes(aj: AjustesEnjambre): string[] {
  const frases: string[] = [];

  if (aj.rol === "auto") {
    frases.push("Rol automático según capacidad del dispositivo");
  } else if (aj.rol === "sembradora-fija") {
    frases.push("Sembradora fija (enchufe permanente)");
  } else if (aj.rol === "sembradora-ocasional") {
    frases.push("Sembradora ocasional (solo cargando y Wi-Fi)");
  } else if (aj.rol === "solo-recolectar") {
    frases.push("Solo recolectar (no sirve contenido)");
  }

  if (aj.sembrarMisNeuronas) {
    frases.push("Sembrar contenido a mis neuronas");
  }
  if (aj.sembrarGrupos) {
    frases.push("Sembrar contenido a mis grupos");
  }
  if (aj.sembrarPublico) {
    frases.push("Sembrar contenido público: activado");
  }
  if (aj.relevoCiego) {
    frases.push("Relé ciego: activado");
  }

  if (!aj.usarRedMedida) {
    frases.push("Solo Wi-Fi");
  }

  frases.push(`Batería mínima: ${aj.bateriaMinPct}% (propias/grupos)`);
  frases.push(`Batería mínima: ${aj.bateriaMinPublicoPct}% (público/relé)`);

  const miBPropia = aj.topeDiaMiB.propia / 1024;
  const miBGrupo = aj.topeDiaMiB.grupo / 1024;
  const miBPublico = aj.topeDiaMiB.publico / 1024;
  frases.push(`Tope diario: ${miBPropia} MiB propio, ${miBGrupo} MiB grupo, ${miBPublico} MiB público`);

  const velocidadMax = Math.ceil((aj.topeDiaMiB.propia / 24 / 60) * 1024);
  frases.push(`Subida máxima: ${velocidadMax} MB/s estimado`);

  if (aj.horarioPublico) {
    frases.push(`Horario público: ${aj.horarioPublico.desdeH}:00 a ${aj.horarioPublico.hastaH}:00`);
  }

  const miBPriv = aj.cuotaMiB.privado / 1024;
  const miBGrp = aj.cuotaMiB.grupo / 1024;
  const miBCom = aj.cuotaMiB.comunidad / 1024;
  const miBPub = aj.cuotaMiB.publico / 1024;
  frases.push(`Cuotas: ${miBPriv}/${miBGrp}/${miBCom}/${miBPub} MiB (privado/grupo/comunidad/público)`);

  return frases;
}