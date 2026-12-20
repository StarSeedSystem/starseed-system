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

export type EstadoPrueba = 'pendiente' | 'en-curso' | 'superada' | 'fallida' | 'bloqueada';

export interface Aprobacion {
  por: string;
  fecha: string;
}

export interface Nota {
  autor: string;
  fecha: string;
  texto: string;
  paraFuturas: boolean;
}

export interface Prueba {
  id: string;
  titulo: string;
  tipo: TipoPrueba;
  area: string;
  plataforma: string;
  version: string;
  estado: EstadoPrueba;
  aprobacion: Aprobacion | null;
  notas: Nota[];
  registradaPor: string;
  fecha: string;
}

export type EventoTablaPruebas =
  | { tipo: 'registrar'; prueba: Prueba }
  | { tipo: 'cambiar-estado'; id: string; estado: EstadoPrueba }
  | { tipo: 'anotar'; id: string; nota: Nota }
  | { tipo: 'aprobar'; id: string; aprobacion: Aprobacion };

export function aplicarEvento(pruebas: Prueba[], evento: EventoTablaPruebas): Prueba[] {
  switch (evento.tipo) {
    case 'registrar':
      return [...pruebas, evento.prueba];
    case 'cambiar-estado':
      return pruebas.map((p) => (p.id === evento.id ? { ...p, estado: evento.estado } : p));
    case 'anotar':
      return pruebas.map((p) =>
        p.id === evento.id ? { ...p, notas: [...p.notas, evento.nota] } : p
      );
    case 'aprobar':
      return pruebas.map((p) => (p.id === evento.id ? { ...p, aprobacion: evento.aprobacion } : p));
    default:
      return pruebas;
  }
}

export interface FiltroPruebas {
  estado?: EstadoPrueba;
  tipo?: TipoPrueba;
  area?: string;
  plataforma?: string;
  version?: string;
  aprobadas?: boolean;
  conNotas?: boolean;
  completadas?: boolean;
}

export function filtrar(pruebas: Prueba[], filtro: FiltroPruebas): Prueba[] {
  return pruebas.filter((p) => {
    if (filtro.estado && p.estado !== filtro.estado) return false;
    if (filtro.tipo && p.tipo !== filtro.tipo) return false;
    if (filtro.area && p.area !== filtro.area) return false;
    if (filtro.plataforma && p.plataforma !== filtro.plataforma) return false;
    if (filtro.version && p.version !== filtro.version) return false;
    if (filtro.aprobadas !== undefined && (!!p.aprobacion) !== filtro.aprobadas) return false;
    if (filtro.conNotas !== undefined && (p.notas.length > 0) !== filtro.conNotas) return false;
    if (filtro.completadas !== undefined) {
      const completada = p.estado === 'superada' || p.estado === 'fallida';
      if (completada !== filtro.completadas) return false;
    }
    return true;
  });
}

export function ordenar(pruebas: Prueba[], criterio: 'fecha' | 'titulo'): Prueba[] {
  return [...pruebas].sort((a, b) => {
    if (criterio === 'fecha') return new Date(b.fecha).getTime() - new Date(a.fecha).getTime();
    return a.titulo.localeCompare(b.titulo);
  });
}

export function resumen(pruebas: Prueba[]) {
  const total = pruebas.length;
  const porEstado = pruebas.reduce((acc, p) => {
    acc[p.estado] = (acc[p.estado] || 0) + 1;
    return acc;
  }, {} as Record<EstadoPrueba, number>);
  const porTipo = pruebas.reduce((acc, p) => {
    acc[p.tipo] = (acc[p.tipo] || 0) + 1;
    return acc;
  }, {} as Record<TipoPrueba, number>);
  const superadas = porEstado['superada'] || 0;
  const porcentajeSuperadas = total > 0 ? (superadas / total) * 100 : 0;
  return { total, porEstado, porTipo, porcentajeSuperadas };
}

export function aCsv(pruebas: Prueba[]): string {
  const headers = ['ID', 'Título', 'Tipo', 'Estado', 'Versión', 'Registrada por', 'Fecha'];
  const rows = pruebas.map((p) => [p.id, p.titulo, p.tipo, p.estado, p.version, p.registradaPor, p.fecha]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
