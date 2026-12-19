export type TipoPrueba = 
  | 'unitaria' 
  | 'integracion' 
  | 'e2e' 
  | 'malla-capa' 
  | 'aparato' 
  | 'rendimiento' 
  | 'seguridad' 
  | 'accesibilidad' 
  | 'visual' 
  | 'manual' 
  | 'nativa' 
  | 'ia';

export type EstadoPrueba = 
  | 'pendiente' 
  | 'en-curso' 
  | 'superada' 
  | 'fallida' 
  | 'bloqueada';

export type Aprobacion = {
  por: string;
  fecha: string;
};

export type Nota = {
  autor: string;
  fecha: string;
  texto: string;
  paraFuturas: boolean;
};

export type Prueba = {
  id: string;
  titulo: string;
  tipo: TipoPrueba;
  area: string;
  plataforma: string;
  version: string;
  capa?: string;
  estado: EstadoPrueba;
  resultado?: string;
  aprobacion: Aprobacion | null;
  notas: Nota[];
  observacionesFuturas: string[];
  evidencia: string[];
  registradaPor: string;
  fecha: string;
};

export type EventoPrueba = 
  | { tipo: 'registrar'; prueba: Prueba }
  | { tipo: 'cambiar-estado'; id: string; estado: EstadoPrueba; resultado?: string }
  | { tipo: 'anotar'; id: string; nota: Nota }
  | { tipo: 'aprobar'; id: string; aprobacion: Aprobacion }
  | { tipo: 'desaprobar'; id: string };

export function aplicarEvento(pruebas: readonly Prueba[], evento: EventoPrueba): Prueba[] {
  switch (evento.tipo) {
    case 'registrar':
      return [...pruebas, evento.prueba];
    case 'cambiar-estado':
      return pruebas.map(p => p.id === evento.id ? { ...p, estado: evento.estado, resultado: evento.resultado } : p);
    case 'anotar':
      return pruebas.map(p => p.id === evento.id ? { ...p, notas: [...p.notas, evento.nota] } : p);
    case 'aprobar':
      return pruebas.map(p => p.id === evento.id ? { ...p, aprobacion: evento.aprobacion } : p);
    case 'desaprobar':
      return pruebas.map(p => p.id === evento.id ? { ...p, aprobacion: null } : p);
    default:
      return [...pruebas];
  }
}

export function ordenar(pruebas: readonly Prueba[], criterio: keyof Prueba): Prueba[] {
  return [...pruebas].sort((a, b) => {
    const valA = a[criterio];
    const valB = b[criterio];
    if (valA! < valB!) return -1;
    if (valA! > valB!) return 1;
    return 0;
  });
}

export function resumen(pruebas: readonly Prueba[]) {
  const total = pruebas.length;
  const porEstado = pruebas.reduce((acc, p) => {
    acc[p.estado] = (acc[p.estado] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);
  
  const superadas = porEstado['superada'] || 0;
  const porcentaje = total > 0 ? (superadas / total) * 100 : 0;
  
  return { total, porEstado, porcentaje };
}

export function aCsv(pruebas: readonly Prueba[]): string {
  const headers = ['id', 'titulo', 'tipo', 'estado'];
  const rows = pruebas.map(p => [p.id, p.titulo, p.tipo, p.estado].join(','));
  return [headers.join(','), ...rows].join('\n');
}

export function filtrar(
  pruebas: readonly Prueba[], 
  filtro: { 
    estado?: EstadoPrueba; 
    tipo?: TipoPrueba; 
    area?: string; 
    plataforma?: string; 
    version?: string; 
    aprobadas?: boolean; 
    conNotas?: boolean; 
    completadas?: boolean;
  }
): Prueba[] {
  return pruebas.filter(p => {
    if (filtro.estado && p.estado !== filtro.estado) return false;
    if (filtro.tipo && p.tipo !== filtro.tipo) return false;
    if (filtro.area && p.area !== filtro.area) return false;
    if (filtro.plataforma && p.plataforma !== filtro.plataforma) return false;
    if (filtro.version && p.version !== filtro.version) return false;
    if (filtro.aprobadas !== undefined && (p.aprobacion !== null) !== filtro.aprobadas) return false;
    if (filtro.conNotas !== undefined && (p.notas.length > 0) !== filtro.conNotas) return false;
    if (filtro.completadas !== undefined) {
      const esCompletada = p.estado === 'superada' || p.estado === 'fallida';
      if (esCompletada !== filtro.completadas) return false;
    }
    return true;
  });
}
