"use client";

import type { CanalArchivos, MotorArchivos } from "./archivos-malla";
import type { ContextoRecepcion } from "./archivos-malla";

export interface DepsPar {
  enviarAPar: (vinculoId: string, data: string) => boolean;
  vinculos: () => ReadonlyArray<{
    vinculoId: string;
    ownerOtro: string;
    canal: string;
    permisos: { archivos: boolean };
  }>;
}

export function canalArchivosDePar(vinculoId: string, deps: DepsPar): CanalArchivos {
  return {
    enviar: (texto: string): boolean => {
      const vinculos = deps.vinculos();
      const vinculo = vinculos.find((v) => v.vinculoId === vinculoId);
      if (!vinculo || vinculo.canal !== "conectado") return false;
      return deps.enviarAPar(vinculoId, texto);
    },
    alMensaje: (cb: (data: string | ArrayBuffer) => void) => {
      // No hay suscriptor directo; el motor se suscribe por manejarMensaje
      return () => {};
    },
  };
}

export function permisoArchivosDeVinculo(vinculoId: string, deps: DepsPar): () => boolean {
  return (): boolean => {
    const vinculos = deps.vinculos();
    const vinculo = vinculos.find((v) => v.vinculoId === vinculoId);
    if (!vinculo) return false;
    if (vinculo.canal !== "conectado") return false;
    return vinculo.permisos.archivos === true;
  };
}

export function contextoRecepcionDePar(
  vinculoId: string,
  deps: DepsPar,
  etiqueta?: string,
): ContextoRecepcion {
  return {
    mismaCuenta: false,
    nodoId: vinculoId,
    etiquetaOrigen: etiqueta,
    verificarPermiso: permisoArchivosDeVinculo(vinculoId, deps),
  };
}

export function enrutarMensajePar(
  vinculoId: string,
  data: string,
  motor: Pick<MotorArchivos, "manejarMensaje">,
  deps: DepsPar,
): boolean {
  let obj: unknown;
  try {
    obj = JSON.parse(data);
  } catch {
    return false;
  }
  if (!obj || typeof obj !== "object") return false;
  const t = (obj as Record<string, unknown>).t;
  if (typeof t !== "string") return false;
  if (!t.startsWith("archivo.") && t !== "archivo") return false;
  const vinculoExists = deps.vinculos().some((v) => v.vinculoId === vinculoId);
  if (!vinculoExists) return false;
  const ctx = contextoRecepcionDePar(vinculoId, deps);
  motor.manejarMensaje(canalArchivosDePar(vinculoId, deps), data, ctx);
  return true;
}