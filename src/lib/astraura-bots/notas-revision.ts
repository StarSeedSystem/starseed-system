import { describe, it, expect } from "vitest";

// Esqueleto para la tarea de notas de revisión
export type Nota = {
  tema: string;
  texto: string;
  revision: number;
};

export type ResultadoGuardado =
  | { ok: true; revision: number }
  | { ok: false; motivo: "revision-vieja" | "demasiado-grande" | "demasiado-temas"; actual?: string; revision?: number };

export const guardarNota = (
  almacen: Map<string, Nota>,
  { tema, texto, revisionEsperada }: { tema: string; texto: string; revisionEsperada: number }
): ResultadoGuardado => {
  const bytes = new TextEncoder().encode(texto).length;
  const limite = tema === "perfil" ? 4096 : 8192;
  if (bytes > limite) return { ok: false, motivo: "demasiado-grande" };
  
  const notaActual = almacen.get(tema);
  if (notaActual && notaActual.revision !== revisionEsperada) {
    return { ok: false, motivo: "revision-vieja", actual: notaActual.texto, revision: notaActual.revision };
  }
  
  if (!notaActual && almacen.size >= 50) return { ok: false, motivo: "demasiado-temas" };
  
  const nuevaRevision = (notaActual?.revision || 0) + 1;
  almacen.set(tema, { tema, texto, revision: nuevaRevision });
  return { ok: true, revision: nuevaRevision };
};

export const leerNota = (almacen: Map<string, Nota>, tema: string): Nota | null => {
  return almacen.get(tema) || null;
};
