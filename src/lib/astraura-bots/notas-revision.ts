/**
 * Bots de Astraura · NOTAS DE REVISIÓN (BOT1012).
 * Cada bot almacena un mapa de {tema} → {tema, texto, revisión}.
 * Límites de bytes por tema: perfil 4096, cualquier otro 8192 (bytes UTF-8).
 * Mínimo 1 tema, máximo 50 por bot.
 * Módulo PURO: sin red, sin disco, sin `node:*`, sin Date.now real.
 */

const MAX_TEMAS = 50;

const limitesBytes = {
  perfil: 4096,
  cualquier_otro: 8192,
};

function bytesTexto(texto: string): number {
  const encoder = new TextEncoder();
  return encoder.encode(texto).length;
}

function obtenerLimite(tema: string): number {
  if (tema === "perfil") return limitesBytes.perfil;
  return limitesBytes.cualquier_otro;
}

export interface Nota {
  tema: string;
  texto: string;
  revision: number;
}

export function guardarNota(
  almacen: Map<string, Nota>,
  { tema, texto, revisionEsperada }: { tema: string; texto: string; revisionEsperada: number },
): { ok: boolean; motivo?: string; actual?: string; revision?: number } {
  if (almacen.size >= MAX_TEMAS) {
    return { ok: false, motivo: "máximo-de-temas", actual: null, revision: null };
  }

  const limite = obtenerLimite(tema);
  const bytes = bytesTexto(texto);
  if (bytes > limite) {
    return { ok: false, motivo: "demasiado-grande", actual: null, revision: null };
  }

  const existente = almacen.get(tema);
  if (existente && existente.revision !== revisionEsperada) {
    return {
      ok: false,
      motivo: "revision-vieja",
      actual: existente.texto,
      revision: existente.revision,
    };
  }

  const nuevaNota: Nota = { tema, texto, revision: existente ? existente.revision + 1 : 1 };
  almacen.set(tema, nuevaNota);
  return { ok: true, actual: nuevaNota.texto, revision: nuevaNota.revision };
}

export function leerNota(almacen: Map<string, Nota>, tema: string): Nota | null {
  const nota = almacen.get(tema);
  return nota ?? null;
}

export function obtenerTemas(almacen: Map<string, Nota>): string[] {
  return Array.from(almacen.keys());
}

export function obtenerNotas(almacen: Map<string, Nota>): Nota[] {
  return Array.from(almacen.values());
}