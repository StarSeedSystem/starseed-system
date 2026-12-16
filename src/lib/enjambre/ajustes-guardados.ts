import {
  AJUSTES_ENJAMBRE_POR_DEFECTO,
  CLAVE_AJUSTES_ENJAMBRE,
  interpretarAjustesEnjambre,
  type AjustesEnjambre,
} from "./politica";

export interface AlmacenTexto {
  leer(k: string): string | null;
  escribir(k: string, v: string): void;
}

export function cargarAjustes(a: AlmacenTexto): AjustesEnjambre {
  try {
    const bruto = a.leer(CLAVE_AJUSTES_ENJAMBRE);
    return interpretarAjustesEnjambre(bruto === null ? undefined : JSON.parse(bruto));
  } catch {
    return interpretarAjustesEnjambre(undefined);
  }
}

export function guardarAjustes(a: AlmacenTexto, ajustes: unknown): AjustesEnjambre {
  const validos = interpretarAjustesEnjambre(ajustes);
  try {
    a.escribir(CLAVE_AJUSTES_ENJAMBRE, JSON.stringify(validos));
  } catch {
    return validos;
  }
  return validos;
}

export function cambiarAjuste<K extends keyof AjustesEnjambre>(
  a: AlmacenTexto,
  clave: K,
  valor: AjustesEnjambre[K],
): AjustesEnjambre {
  return guardarAjustes(a, { ...cargarAjustes(a), [clave]: valor });
}

export function restablecerAjustes(a: AlmacenTexto): AjustesEnjambre {
  return guardarAjustes(a, AJUSTES_ENJAMBRE_POR_DEFECTO);
}

const NOMBRES_ROL: Record<AjustesEnjambre["rol"], string> = {
  auto: "Rol automático",
  "sembradora-fija": "Sembradora fija",
  "sembradora-ocasional": "Sembradora ocasional",
  "solo-recolectar": "Solo recolectar",
};

function horaLocal(hora: number): string {
  return `${String(hora).padStart(2, "0")}:00`;
}

export function resumenAjustes(aj: AjustesEnjambre): string[] {
  const t = aj.topeDiaMiB;
  const q = aj.cuotaMiB;
  return [
    `Rol: ${NOMBRES_ROL[aj.rol]}`,
    aj.sembrarMisNeuronas ? "Comparte con mis neuronas" : "No comparte con mis neuronas",
    aj.sembrarGrupos ? "Comparte con grupos y comunidades" : "No comparte con grupos y comunidades",
    aj.sembrarPublico ? "Comparte contenido público" : "No comparte contenido público",
    aj.relevoCiego ? "Guarda contenido ajeno cifrado" : "No guarda contenido ajeno cifrado",
    `Batería mínima para compartir: ${aj.bateriaMinPct} %`,
    `Batería mínima para público y relé: ${aj.bateriaMinPublicoPct} %`,
    aj.usarRedMedida ? "Permite usar datos medidos" : "Solo con Wi‑Fi para Internet",
    `Subida máxima ${t.propia} MiB al día para mis neuronas, ${t.grupo} MiB para grupos y ${t.publico} MiB para público`,
    `Hasta ${aj.maxSubidas} subidas simultáneas`,
    aj.horarioPublico
      ? `Contenido público de ${horaLocal(aj.horarioPublico.desdeH)} a ${horaLocal(aj.horarioPublico.hastaH)}`
      : "Contenido público todo el día",
    `Razón blanda de grupo: ${aj.ratioSuave}`,
    `Cuota de almacenamiento: ${q.privado} MiB privados, ${q.grupo} MiB de grupo, ${q.comunidad} MiB de comunidad y ${q.publico} MiB públicos`,
  ];
}
