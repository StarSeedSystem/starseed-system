export interface DestinoIA {
  via: 'local' | 'malla-local' | 'red-starseed' | 'antena' | 'internet';
  neuronaId: string;
  baseUrl: string | null;
  motivo: string;
}

export interface ModeloServidor {
  id: string;
  nombre: string;
  baseUrl: string;
  neuronaId: string;
  via: DestinoIA['via'];
  motivo: string;
  local: boolean;
}

export function modelosDeServidorPropio(destino: DestinoIA, ids: readonly string[]): ModeloServidor[] {
  if (!destino.baseUrl || (!destino.baseUrl.startsWith('http://') && !destino.baseUrl.startsWith('https://'))) {
    return [];
  }

  const result: ModeloServidor[] = [];
  const seenIds = new Set<string>();

  for (const id of ids) {
    if (!id || id.length > 120 || seenIds.has(id)) continue;
    seenIds.add(id);

    result.push({
      id: `servidor-propio/${id}`,
      nombre: id,
      baseUrl: destino.baseUrl,
      neuronaId: destino.neuronaId,
      via: destino.via,
      motivo: destino.motivo,
      local: destino.via === 'local' || destino.via === 'malla-local',
    });

    if (result.length >= 50) break;
  }

  return result;
}

export function elegirModeloPropio(modelos: ModeloServidor[], preferido?: string): ModeloServidor | null {
  if (modelos.length === 0) return null;
  if (preferido) {
    const encontrado = modelos.find(m => m.id === preferido);
    if (encontrado) return encontrado;
  }
  return modelos[0];
}
