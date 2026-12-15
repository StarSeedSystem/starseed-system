import { crearEstadoNeuronaSync, type EstadoNeuronaSync } from "./sincronia-neurona";
export interface AlmacenTexto {
  leer(k: string): string | null;
  escribir(k: string, v: string): void;
  borrar?(k: string): void;
}
export const claveSync = (neuronaId: string, aparatoId: string) =>
  `starseed.neurona-sync.v1.${neuronaId}.${aparatoId}`;
export const MAX_COLA = 500;
export const MAX_CONFLICTOS = 100;
export const MAX_BYTES = 512 * 1024;
type Cola = EstadoNeuronaSync["colaPendiente"];
type Conflictos = EstadoNeuronaSync["conflictos"];
function objeto(valor: unknown): Record<string, unknown> | null {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : null;
}
function numeroFinito(valor: unknown): valor is number {
  return typeof valor === "number" && Number.isFinite(valor);
}
function bytesDe(texto: string): number {
  return new TextEncoder().encode(texto).byteLength;
}
function sanearCampos(crudo: unknown): EstadoNeuronaSync["campos"] {
  const fuente = objeto(crudo);
  if (!fuente) return {};
  const campos: EstadoNeuronaSync["campos"] = {};
  for (const [nombre, valor] of Object.entries(fuente)) {
    const registro = objeto(valor);
    if (!registro || !numeroFinito(registro.timestamp) || typeof registro.aparatoId !== "string") continue;
    campos[nombre] = { valor: registro.valor, timestamp: registro.timestamp, aparatoId: registro.aparatoId };
  }
  return campos;
}
function sanearCola(crudo: unknown): Cola {
  if (!Array.isArray(crudo)) return [];
  const cola: Cola = [];
  for (const valor of crudo) {
    const cambio = objeto(valor);
    if (!cambio || typeof cambio.id !== "string" || typeof cambio.campo !== "string"
      || !numeroFinito(cambio.timestamp) || !numeroFinito(cambio.intentos)) continue;
    cola.push({
      id: cambio.id, campo: cambio.campo, valor: cambio.valor, timestamp: cambio.timestamp, intentos: cambio.intentos,
    });
  }
  return cola.slice(-MAX_COLA);
}
function sanearConflictos(crudo: unknown): Conflictos {
  if (!Array.isArray(crudo)) return [];
  const conflictos: Conflictos = [];
  for (const valor of crudo) {
    const conflicto = objeto(valor);
    if (!conflicto || typeof conflicto.campo !== "string"
      || !numeroFinito(conflicto.timestampLocal) || !numeroFinito(conflicto.timestampRemoto)
      || !numeroFinito(conflicto.resueltoEn)) continue;
    conflictos.push({
      campo: conflicto.campo, valorLocal: conflicto.valorLocal, valorRemoto: conflicto.valorRemoto,
      timestampLocal: conflicto.timestampLocal, timestampRemoto: conflicto.timestampRemoto, resueltoEn: conflicto.resueltoEn,
    });
  }
  return conflictos.slice(-MAX_CONFLICTOS);
}
export function guardarEstadoSync(a: AlmacenTexto, e: EstadoNeuronaSync): boolean {
  try {
    const estado: EstadoNeuronaSync = {
      ...e, colaPendiente: e.colaPendiente.slice(-MAX_COLA), conflictos: e.conflictos.slice(-MAX_CONFLICTOS),
    };
    let json = JSON.stringify(estado);
    if (json === undefined) return false;
    while (bytesDe(json) > MAX_BYTES) {
      if (estado.colaPendiente.length > 0) {
        estado.colaPendiente.shift();
      } else if (estado.conflictos.length > 0) {
        estado.conflictos.shift();
      } else {
        return false;
      }
      json = JSON.stringify(estado);
      if (json === undefined) return false;
    }
    a.escribir(claveSync(e.neuronaId, e.aparatoId), json);
    return true;
  } catch {
    return false;
  }
}
export function cargarEstadoSync(
  a: AlmacenTexto,
  neuronaId: string,
  aparatoId: string,
): EstadoNeuronaSync {
  const nuevo = crearEstadoNeuronaSync(neuronaId, aparatoId);
  try {
    const texto = a.leer(claveSync(neuronaId, aparatoId));
    if (!texto) return nuevo;
    const raiz = objeto(JSON.parse(texto));
    if (!raiz || raiz.neuronaId !== neuronaId || raiz.aparatoId !== aparatoId) return nuevo;
    return {
      neuronaId,
      aparatoId,
      campos: sanearCampos(raiz.campos),
      colaPendiente: sanearCola(raiz.colaPendiente),
      conflictos: sanearConflictos(raiz.conflictos),
    };
  } catch {
    return nuevo;
  }
}
export function olvidarEstadoSync(
  a: AlmacenTexto,
  neuronaId: string,
  aparatoId: string,
): void {
  try {
    a.borrar?.(claveSync(neuronaId, aparatoId));
  } catch {
    return;
  }
}
