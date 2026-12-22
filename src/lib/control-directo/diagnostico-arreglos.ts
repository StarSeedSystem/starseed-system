/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar)
 */

import type { ResultadoDiagnostico } from "./diagnostico";

export interface ArregloDiagnostico {
  idPaquete: string;
  accion: string;
  bloqueaControlDirecto: boolean;
}

const MAPA_CAPA_A_PAQUETE: Record<string, { id: string; nombre: string; bloqueaControlDirecto: boolean }> = {
  BitNet: { id: "bitnet-b1.58", nombre: "BitNet", bloqueaControlDirecto: true },
  Ollama: { id: "ai-ollama-local", nombre: "Ollama", bloqueaControlDirecto: false },
  Laya: { id: "laya", nombre: "Laya", bloqueaControlDirecto: false },
  Needle: { id: "laya", nombre: "Needle", bloqueaControlDirecto: false },
  Jev: { id: "openjev", nombre: "Jev", bloqueaControlDirecto: false },
  Bonsai: { id: "decider", nombre: "Bonsai", bloqueaControlDirecto: false },
};

function mensajeArreglo(capa: string, paquete: { id: string; nombre: string }): string {
  switch (capa) {
    case "BitNet":
      return `Instala ${paquete.nombre} desde la Librería (id: ${paquete.id})`;
    case "Ollama":
      return `Arranca ${paquete.nombre} o instálalo desde la Librería (id: ${paquete.id})`;
    case "Laya":
      return `Instala ${paquete.nombre} desde la Librería (id: ${paquete.id})`;
    case "Needle":
      return `Instala ${paquete.nombre} (Laya) desde la Librería (id: ${paquete.id})`;
    case "Jev":
      return `Configura ${paquete.nombre} en Ajustes → Inteligencia o instálalo desde la Librería (id: ${paquete.id})`;
    case "Bonsai":
      return `Instala ${paquete.nombre} desde la Librería (id: ${paquete.id})`;
    default:
      return `Revisa ${capa} (paquete: ${paquete.id})`;
  }
}

export function arreglosPara(
  revision: Record<string, ResultadoDiagnostico>
): ArregloDiagnostico[] {
  const fallos: ArregloDiagnostico[] = [];

  for (const [capa, resultado] of Object.entries(revision)) {
    if (resultado.pasa) continue;

    const info = MAPA_CAPA_A_PAQUETE[capa];
    if (!info) continue;

    fallos.push({
      idPaquete: info.id,
      accion: mensajeArreglo(capa, info),
      bloqueaControlDirecto: info.bloqueaControlDirecto,
    });
  }

  // Orden estable: primero lo que bloquea el control directo, luego por nombre de capa
  fallos.sort((a, b) => {
    if (a.bloqueaControlDirecto !== b.bloqueaControlDirecto) {
      return a.bloqueaControlDirecto ? -1 : 1;
    }
    return a.idPaquete.localeCompare(b.idPaquete);
  });

  return fallos;
}
