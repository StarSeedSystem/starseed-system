export interface Nota {
  tema: string;
  texto: string;
  revision: number;
}

export interface EntradaGuardarNota {
  tema: string;
  texto: string;
  revisionEsperada: number;
}

export type ResultadoGuardarNota =
  | { ok: true; nota: Nota }
  | { ok: false; motivo: "revision-vieja"; actual: string; revision: number }
  | { ok: false; motivo: "demasiado-grande" }
  | { ok: false; motivo: "demasiados-temas" };

export type AlmacenNotas = Map<string, Nota>;

const MAX_BYTES_PERFIL = 4096;
const MAX_BYTES_TEMA = 8192;
const MAX_TEMAS = 50;

export function guardarNota(
  almacen: AlmacenNotas,
  entrada: EntradaGuardarNota,
): ResultadoGuardarNota {
  const actual = almacen.get(entrada.tema);
  const revision = actual?.revision ?? 0;
  if (entrada.revisionEsperada !== revision) {
    return { ok: false, motivo: "revision-vieja", actual: actual?.texto ?? "", revision };
  }
  if (!actual && almacen.size >= MAX_TEMAS) {
    return { ok: false, motivo: "demasiados-temas" };
  }
  const maximo = entrada.tema === "perfil" ? MAX_BYTES_PERFIL : MAX_BYTES_TEMA;
  if (new TextEncoder().encode(entrada.texto).length > maximo) {
    return { ok: false, motivo: "demasiado-grande" };
  }
  const nota: Nota = { tema: entrada.tema, texto: entrada.texto, revision: revision + 1 };
  almacen.set(entrada.tema, nota);
  return { ok: true, nota };
}

export function leerNota(almacen: AlmacenNotas, tema: string): Nota | null {
  return almacen.get(tema) ?? null;
}
