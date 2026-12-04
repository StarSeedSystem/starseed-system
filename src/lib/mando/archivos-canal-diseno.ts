export type AdjuntoCanalDiseno = {
  nombre: string;
  formato: 
    | 'vector-svg'
    | 'imagen'
    | 'video'
    | 'audio'
    | 'timeline'
    | 'blender-3d'
    | 'lut'
    | 'hyperframes-html'
    | 'json'
    | 'markdown'
    | 'csv'
    | 'archivo';
  tamano: number; // en bytes
  ruta_capa: string;
  url_biblioteca: string;
  url_visor: string;
  url_drive: string;
};

export function normalizarAdjuntosDiseno(raw: any): AdjuntoCanalDiseno[] {
  return raw.map((adjunto: any): AdjuntoCanalDiseno => {
    const formato = adjunto.formato || 'archivo';
    return {
      nombre: adjunto.nombre || 'sin_titulo',
      formato: formato as AdjuntoCanalDiseno['formato'],
      tamano: adjunto.tamano || 0,
      ruta_capa: adjunto.ruta_capa || '/',
      url_biblioteca: `/library?tab=personal&capa=produccion-starseed&ruta=${encodeURIComponent(adjunto.ruta_capa)}`,
      url_visor: adjunto.url_visor || `/visualizar?ruta=${encodeURIComponent(adjunto.ruta_capa)}`,
      url_drive: adjunto.url_drive || '',
    };
  });
}

export function agruparAdjuntosPorFormato(lista: AdjuntoCanalDiseno[]): Record<string, AdjuntoCanalDiseno[]> {
  return lista.reduce((acumulador, adjunto) => {
    const formato = adjunto.formato;
    if (!acumulador[formato]) {
      acumulador[formato] = [];
    }
    acumulador[formato].push(adjunto);
    return acumulador;
  }, {} as Record<string, AdjuntoCanalDiseno[]>);
}

export function etiquetaFormatoDiseno(formato: AdjuntoCanalDiseno['formato']): string {
  const etiquetas: Record<AdjuntoCanalDiseno['formato'], string> = {
    'vector-svg': 'Vector SVG',
    'imagen': 'Imagen',
    'video': 'Vídeo',
    'audio': 'Audio',
    'timeline': 'Línea de tiempo',
    'blender-3d': 'Modelo 3D (Blender)',
    'lut': 'LUT de color',
    'hyperframes-html': 'Animación HTML (HyperFrames)',
    'json': 'Archivo JSON',
    'markdown': 'Documento Markdown',
    'csv': 'Tabla CSV',
    'archivo': 'Archivo genérico',
  };
  return etiquetas[formato] || 'Formato desconocido';
}