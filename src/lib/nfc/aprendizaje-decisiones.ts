export type Decision = { 
  neuronaId: string; 
  accion: "aceptada" | "rechazada" | "ignorada"; 
  en: number 
};

export type Sugerencia = { 
  neuronaId: string; 
  sugerencia: "recordar" | "ignorar"; 
  confianza: number; 
  motivo: string 
};

/** 
   * Genera sugerencias de aprendizaje basadas en las decisiones pasadas de una neurona.
   * No aplica nada solo: el llamador decide qué hacer con la sugerencia.
   * Las neuronas propias (del mismo usuario) se saltan por medio de `propias`.
   */
export function sugerirPorNeurona(
  decisiones: readonly Decision[], 
  ahora: number, 
  opciones: { minimo?: number; diasVigencia?: number; propias?: ReadonlySet<string> } = {}
): Sugerencia[] {
  const minimo = opciones.minimo ?? 3;
  const diasVigencia = opciones.diasVigencia ?? 30;
  const propias = opciones.propias ?? new Set<string>();
  const limiteTiempo = ahora - diasVigencia * 24 * 60 * 60 * 1000;

  const decisionesVigentes = decisiones.filter(d => d.en >= limiteTiempo && !propias.has(d.neuronaId));
  
  const porNeurona = decisionesVigentes.reduce((acc, d) => {
    if (!acc[d.neuronaId]) acc[d.neuronaId] = [];
    acc[d.neuronaId].push(d);
    return acc;
  }, {} as Record<string, Decision[]>);

  const sugerencias: Sugerencia[] = [];

  for (const neuronaId in porNeurona) {
    const d = porNeurona[neuronaId];
    if (d.length < minimo) continue;

    const aceptadas = d.filter(x => x.accion === "aceptada").length;
    const rechazadasIgnoradas = d.filter(x => x.accion === "rechazada" || x.accion === "ignorada").length;

    if (aceptadas === d.length) {
      sugerencias.push({
        neuronaId,
        sugerencia: "recordar",
        confianza: 1,
        motivo: `La aceptaste ${d.length} veces seguidas.`
      });
    } else if (rechazadasIgnoradas / d.length >= 0.8) {
      sugerencias.push({
        neuronaId,
        sugerencia: "ignorar",
        confianza: Math.round((rechazadasIgnoradas / d.length) * 100) / 100,
        motivo: "Se ha rechazado o ignorado frecuentemente."
      });
    }
  }

  return sugerencias.sort((a, b) => b.confianza - a.confianza || a.neuronaId.localeCompare(b.neuronaId));
}
