/**
 * Bots/dots de Astraura · NOTAS CON CONTROL DE REVISIÓN (BOT1214F · P10).
 * Contrato: architecture/astraura-bots-fuentes-extra.md §6 P10.
 *
 * Nota = documento completo con control de revisión optimista.
 * Módulo PURO: sin red, sin disco, sin reloj.
 */

export interface Nota {
  tema: string;
  texto: string;
  revision: number;
}

export interface GuardarOk {
  ok: true;
  revision: number;
}

export interface GuardarErrorRevisionVieja {
  ok: false;
  motivo: "revision-vieja";
  actual: string;
  revision: number;
}

export interface GuardarErrorDemasiadoGrande {
  ok: false;
  motivo: "demasiado-grande";
}

export interface GuardarErrorDemasiadosTemas {
  ok: false;
  motivo: "demasiados-temas";
}

export type ResultadoGuardar =
  | GuardarOk
  | GuardarErrorRevisionVieja
  | GuardarErrorDemasiadoGrande
  | GuardarErrorDemasiadosTemas;

const MAX_TEMAS = 50;
const LIMITE_PERFIL = 4096;
const LIMITE_OTRO = 8192;

function bytesUtf8(s: string): number {
  return new TextEncoder().encode(s).length;
}

function limitePara(tema: string): number {
  return tema === "perfil" ? LIMITE_PERFIL : LIMITE_OTRO;
}

export function guardarNota(
  almacen: Map<string, Nota>,
  entrada: { tema: string; texto: string; revisionEsperada: number },
): ResultadoGuardar {
  const { tema, texto, revisionEsperada } = entrada;

  if (bytesUtf8(texto) > limitePara(tema)) {
    return { ok: false, motivo: "demasiado-grande" };
  }

  const existente = almacen.get(tema);

  if (existente) {
    if (existente.revision !== revisionEsperada) {
      return {
        ok: false,
        motivo: "revision-vieja",
        actual: existente.texto,
        revision: existente.revision,
      };
    }
    almacen.set(tema, { tema, texto, revision: existente.revision + 1 });
    return { ok: true, revision: existente.revision + 1 };
  }

  if (almacen.size >= MAX_TEMAS) {
    return { ok: false, motivo: "demasiados-temas" };
  }

  almacen.set(tema, { tema, texto, revision: 1 });
  return { ok: true, revision: 1 };
}

export function leerNota(almacen: Map<string, Nota>, tema: string): Nota | null {
  return almacen.get(tema) ?? null;
}