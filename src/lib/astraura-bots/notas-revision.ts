/**
 * Astraura Bots - Módulo de notas con control de revisión.
 * Permite guardar notas temáticas con revisión incremental.
 */

export interface Nota {
  tema: string;
  texto: string;
  revision: number;
}

export interface ResultadoGuardado {
  ok: boolean;
  motivo?: 'revision-vieja' | 'demasiado-grande' | 'limite-temas';
  actual?: string;
  revision?: number;
}

export const MAX_TEMAS = 50;
const MAX_BYTES_PERFIL = 4096;
const MAX_BYTES_OTROS = 8192;

export function guardarNota(
  almacen: Map<string, Nota>,
  { tema, texto, revisionEsperada }: { tema: string; texto: string; revisionEsperada: number }
): ResultadoGuardado {
  if (almacen.size >= MAX_TEMAS && !almacen.has(tema)) {
    return { ok: false, motivo: 'limite-temas' };
  }

  const notaExistente = almacen.get(tema);
  
  if (notaExistente && notaExistente.revision !== revisionEsperada) {
    return { 
      ok: false, 
      motivo: 'revision-vieja', 
      actual: notaExistente.texto, 
      revision: notaExistente.revision 
    };
  }

  const encoder = new TextEncoder();
  const bytes = encoder.encode(texto).length;
  const limite = tema === 'perfil' ? MAX_BYTES_PERFIL : MAX_BYTES_OTROS;

  if (bytes > limite) {
    return { ok: false, motivo: 'demasiado-grande' };
  }

  const nuevaRevision = (notaExistente?.revision ?? 0) + 1;
  almacen.set(tema, { tema, texto, revision: nuevaRevision });

  return { ok: true };
}

export function leerNota(almacen: Map<string, Nota>, tema: string): Nota | null {
  return almacen.get(tema) || null;
}
