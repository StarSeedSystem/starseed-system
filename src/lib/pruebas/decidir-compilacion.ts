/**
 * Decide si se compila la última versión de main tras arreglos nativos
 * (plan de pruebas 01-12): solo la ÚLTIMA versión, con CI verde; nunca
 * intermedias. Módulo puro: sin red, sin disco, sin git.
 */

export type CommitMain = {
  sha: string;
  fecha: string; // ISO
  tocaNativo: boolean;
  ci: "verde" | "rojo" | "pendiente";
};

export type Decision = {
  compilar: boolean;
  sha: string | null;
  motivo: string;
};

export function decidirCompilacion(
  commits: readonly CommitMain[],
  ultimoShaCompilado: string | null,
): Decision {
  if (commits.length === 0) {
    return { compilar: false, sha: null, motivo: "sin commits" };
  }

  // Ordena por fecha sin tocar la entrada del que llama.
  const ordenados = [...commits].sort(
    (a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime(),
  );

  // Solo cuentan los commits posteriores al último compilado; si ese sha
  // no aparece en la lista, se trata como si no hubiera ninguno compilado.
  let nuevos = ordenados;
  if (ultimoShaCompilado !== null) {
    const indice = ordenados.findIndex((c) => c.sha === ultimoShaCompilado);
    if (indice !== -1) nuevos = ordenados.slice(indice + 1);
  }

  if (!nuevos.some((c) => c.tocaNativo)) {
    return { compilar: false, sha: null, motivo: "sin arreglos nativos nuevos" };
  }

  // El candidato es SIEMPRE el más reciente de la lista, nunca uno intermedio.
  const ultima = ordenados[ordenados.length - 1];
  if (ultima.ci === "rojo") {
    return { compilar: false, sha: null, motivo: "la última versión no tiene CI verde" };
  }
  if (ultima.ci === "pendiente") {
    return { compilar: false, sha: null, motivo: "la CI de la última versión está pendiente" };
  }

  return {
    compilar: true,
    sha: ultima.sha,
    motivo: "hay arreglos nativos nuevos y la última versión está en verde",
  };
}
