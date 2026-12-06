export type CommitMain = {
  sha: string;
  fecha: string;
  tocaNativo: boolean;
  ci: 'verde' | 'rojo' | 'pendiente';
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
  if (commits.length === 0) {
    return { compilar: false, sha: null, motivo: 'sin commits' };
  }

  const sorted = [...commits].sort((a, b) => new Date(a.fecha).getTime() - new Date(b.fecha).getTime());

  let relevantCommits = sorted;
  if (ultimoShaCompilado !== null) {
    const index = sorted.findIndex(c => c.sha === ultimoShaCompilado);
    if (index !== -1) {
      relevantCommits = sorted.slice(index + 1);
    }
  }

  const conNativo = relevantCommits.filter(c => c.tocaNativo);
  if (conNativo.length === 0) {
    return { compilar: false, sha: null, motivo: 'sin arreglos nativos nuevos' };
  }

  const ultimo = relevantCommits[relevantCommits.length - 1];
  if (ultimo.ci !== 'verde') {
    const motivo = ultimo.ci === 'pendiente' ? 'la última versión no tiene CI verde' : 'la última versión no tiene CI verde';
    return { compilar: false, sha: null, motivo };
  }

  return { compilar: true, sha: ultimo.sha, motivo: 'última versión con arreglos nativos y CI verde' };
}