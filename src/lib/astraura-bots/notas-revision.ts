export interface Nota {
  tema: string;
  texto: string;
  revision: number;
}

export interface ResultadoGuardado {
  ok: boolean;
  motivo?: "revision-vieja" | "demasiado-grande" | "demasiados-temas";
  actual?: string;
  revision?: number;
}

export interface AlmacenNota extends Map<string, Nota> {}

const MAX_TEMAS = 50;
const BYTES_PORFILI = 4096;
const BYTES_OTROS = 8192;

function contarBytes(texto: string): number {
  return new TextEncoder().encode(texto).length;
}

export function leerNota(
  almacen: Map<string, Nota>,
  tema: string,
): Nota | null {
  return almacen.get(tema) ?? null;
}

export function guardarNota(
  almacen: Map<string, Nota>,
  params: { tema: string; texto: string; revisionEsperada: number },
): ResultadoGuardado {
  const { tema, texto, revisionEsperada } = params;

  if (almacen.size >= MAX_TEMAS && !almacen.has(tema)) {
    return { ok: false, motivo: "demasiados-temas" };
  }

  const bytesTexto = contarBytes(texto);
  const limite = tema === "perfil" ? BYTES_PORFILI : BYTES_OTROS;

  if (bytesTexto > limite) {
    return { ok: false, motivo: "demasiado-grande" };
  }

  const actual = almacen.get(tema);
  if (actual && actual.revision !== revisionEsperada) {
    return {
      ok: false,
      motivo: "revision-vieja",
      actual: actual.texto,
      revision: actual.revision,
    };
  }

  almacen.set(tema, {
    tema,
    texto,
    revision: (actual?.revision ?? 0) + 1,
  });

  return { ok: true };
}