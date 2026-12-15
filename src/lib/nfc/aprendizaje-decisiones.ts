// Módulo puro: sugerencias de recordar/ignorar basadas en decisiones pasadas.
// No toca preferencias: aplicar es decisión de la persona.

export type Decision = {
  neuronaId: string;
  accion: "aceptada" | "rechazada" | "ignorada";
  en: number;
};

export type Sugerencia = {
  neuronaId: string;
  sugerencia: "recordar" | "ignorar";
  confianza: number;
  motivo: string;
};

/**
 * Sugiere "recordar" o "ignorar" para una neurona basándose en sus decisiones recientes.
 *
 * Reglas por defecto (minimo = 3, diasVigencia = 30):
 * - Si >= 3 decisiones vigentes de esa neurona y TODAS son "aceptada" -> sugerir "recordar"
 * - Si >= 3 y la proporcion de "rechazada"+"ignorada" >= 0.8 -> sugerir "ignorar"
 * - Si no, no sugiere
 *
 * @param decisiones Todas las decisiones registradas
 * @param ahora Tiempo actual (ms desde epoch)
 * @param opciones Configuracion opcional (minimo, diasVigencia)
 * @param propias Neuronas propias que se deben saltar
 * @returns Sugerencias ordenadas por confianza descendente y luego neuronaId
 */
export function sugerirPorNeurona(
  decisiones: readonly Decision[],
  ahora: number,
  opciones?: { minimo?: number; diasVigencia?: number },
  propias?: ReadonlySet<string>
): Sugerencia[] {
  const minimo = opciones?.minimo ?? 3;
  const diasVigencia = opciones?.diasVigencia ?? 30;
  const corteVigencia = ahora - diasVigencia;

  // Agrupar decisiones por neurona, saltando las propias
  const porNeurona = new Map<string, Decision[]>();

  for (const d of decisiones) {
    if (propias && propias.has(d.neuronaId)) {
      continue;
    }
    if (d.en < corteVigencia) {
      continue;
    }
    const existentes = porNeurona.get(d.neuronaId) ?? [];
    existentes.push(d);
    porNeurona.set(d.neuronaId, existentes);
  }

  const sugerencias: Sugerencia[] = [];

  for (const [neuronaId, decs] of porNeurona) {
    if (decs.length < minimo) {
      continue;
    }

    const total = decs.length;
    const aceptadas = decs.filter((d) => d.accion === "aceptada").length;
    const rechazadasOIgnoradas = decs.filter(
      (d) => d.accion === "rechazada" || d.accion === "ignorada"
    ).length;

    // Si todas son "aceptada" -> sugerir "recordar"
    if (aceptadas === total) {
      const confianza = Math.round((aceptadas / total) * 100) / 100;
      sugerencias.push({
        neuronaId,
        sugerencia: "recordar",
        confianza,
        motivo: `La aceptaste ${total} veces seguidas.`,
      });
      continue;
    }

    // Si proporcion de "rechazada"+ "ignorada" >= 0.8 -> sugerir "ignorar"
    const proporcion = rechazadasOIgnoradas / total;
    if (proporcion >= 0.8) {
      const confianza = Math.round(proporcion * 100) / 100;
      sugerencias.push({
        neuronaId,
        sugerencia: "ignorar",
        confianza,
        motivo: `La rechazaste o ignoraste ${rechazadasOIgnoradas} de ${total} veces.`,
      });
    }
  }

  // Ordenar por confianza descendente y luego neuronaId
  sugerencias.sort((a, b) => {
    if (b.confianza !== a.confianza) {
      return b.confianza - a.confianza;
    }
    return a.neuronaId.localeCompare(b.neuronaId);
  });

  return sugerencias;
}