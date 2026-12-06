export type CommitMain = {
  sha: string;
  fecha: string /* ISO */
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
  ultimoShaCompilado: string | null
): Decision {
  const ordenados = [...commits].sort((a, b) =>
    new Date(b.fecha).getTime() - new Date(a.fecha).getTime()
  );

  if (ordenados.length === 0) {
    return { compilar: false, sha: null, motivo: "sin commits" };
  }

  let posteriores: CommitMain[];
  if (ultimoShaCompilado === null) {
    posteriores = ordenados;
  } else {
    const idx = ordenados.findIndex((c) => c.sha === ultimoShaCompilado);
    if (idx === -1) {
      posteriores = ordenados;
    } else {
      posteriores = ordenados.slice(0, idx);
    }
  }

  if (posteriores.length === 0) {
    return { compilar: false, sha: null, motivo: "sin commits" };
  }

  const tocaNativo = posteriores.some((c) => c.tocaNativo);

  if (!tocaNativo) {
    return {
      compilar: false,
      sha: null,
      motivo: "sin arreglos nativos nuevos",
    };
  }

  const candidato = posteriores[0];

  if (candidato.ci !== "verde") {
    return {
      compilar: false,
      sha: null,
      motivo: "la última versión no tiene CI verde",
    };
  }

  return {
    compilar: true,
    sha: candidato.sha,
    motivo: "arreglos nativos nuevos con CI verde",
  };
}