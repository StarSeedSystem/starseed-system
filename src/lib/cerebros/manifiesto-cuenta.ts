// Manifiesto de la cuenta: lectura pura de starseed_memory_root/cerebro/manifiesto-cuenta.json
// Servido por el nodo de MetaGenesis o la nube; nunca se sincronizan secretos.

export interface ArchivoManifiesto {
  ruta: string;
  medio?: string;
  privado?: boolean;
  tipo?: string;
  tamano?: number;
}

export interface ManifiestoCuenta {
  version?: number;
  generado?: string;
  proyectos: ProyectoManifiesto[];
}

export interface ProyectoManifiesto {
  proyecto: string;
  canales: CanalManifiesto[];
}

export interface CanalManifiesto {
  canal: string;
  tipos: TipoGrupoManifiesto[];
}

export interface TipoGrupoManifiesto {
  tipo: string;
  archivos: ArchivoManifiesto[];
}

const RUTA_MANIFIESTO = 'starseed_memory_root/cerebro/manifiesto-cuenta.json';

export function urlManifiesto(base?: string): string {
  const raiz = base || process.env.ASTRAURA_CLOUD_URL || '/starseed_memory_root';
  return `${raiz.replace(/\/+$/, '')}/${RUTA_MANIFIESTO}`;
}

// Lee el manifiesto desde el nodo de MetaGenesis o la nube; tolera fallos de red
export async function leerManifiestoCuenta(base?: string): Promise<ManifiestoCuenta | null> {
  try {
    const respuesta = await fetch(urlManifiesto(base));
    if (!respuesta.ok) return null;
    const datos = (await respuesta.json()) as Partial<ManifiestoCuenta>;
    if (!datos || !Array.isArray(datos.proyectos)) return null;
    return datos as ManifiestoCuenta;
  } catch {
    return null;
  }
}

// Agrupa la lista plana de archivos por proyecto → canal → tipo (agrupación del cerebro de la cuenta)
export function agruparManifiesto(
  archivos: ArchivoManifiesto[],
  excluidos: string[] = [],
): ProyectoManifiesto[] {
  const porProyecto = new Map<string, Map<string, Map<string, ArchivoManifiesto[]>>>();
  const conjuntoExcluidos = new Set(excluidos);
  for (const archivo of archivos) {
    if (!archivo || typeof archivo.ruta !== 'string' || archivo.ruta.length === 0) continue;
    if (conjuntoExcluidos.has(archivo.ruta)) continue;
    const partes = archivo.ruta.split('/');
    const nombreProyecto = partes[0] || 'sin-proyecto';
    const nombreCanal = partes.length > 2 ? partes[partes.length - 2] : 'raíz';
    const tipo = archivo.tipo || extensionDe(archivo.ruta);
    if (!porProyecto.has(nombreProyecto)) porProyecto.set(nombreProyecto, new Map());
    const porCanal = porProyecto.get(nombreProyecto)!;
    if (!porCanal.has(nombreCanal)) porCanal.set(nombreCanal, new Map());
    const porTipo = porCanal.get(nombreCanal)!;
    if (!porTipo.has(tipo)) porTipo.set(tipo, []);
    porTipo.get(tipo)!.push(archivo);
  }
  const proyectos: ProyectoManifiesto[] = [];
  for (const [proyecto, canales] of porProyecto) {
    const listaCanales: CanalManifiesto[] = [];
    for (const [canal, tipos] of canales) {
      const listaTipos: TipoGrupoManifiesto[] = [];
      for (const [tipo, lista] of tipos) {
        listaTipos.push({ tipo, archivos: lista });
      }
      listaCanales.push({ canal, tipos: listaTipos });
    }
    proyectos.push({ proyecto, canales: listaCanales });
  }
  return proyectos;
}

export function extensionDe(ruta: string): string {
  const nombre = ruta.split('/').pop() || '';
  const punto = nombre.lastIndexOf('.');
  return punto > 0 ? nombre.slice(punto + 1).toLowerCase() : 'sin-tipo';
}

// Visor universal de la Biblioteca: devuelve la URL de apertura según el formato del archivo,
// usable desde cualquier neurona (móvil, tablet, escritorio, TV).
export type VisorFormato = 'texto' | 'imagen' | 'audio' | 'video' | 'pdf' | 'nota' | 'datos';

const FORMATOS: Record<VisorFormato, RegExp> = {
  texto: /\.(txt|md|ts|tsx|js|py|sh|json|ya?ml)$/i,
  imagen: /\.(png|jpe?g|gif|webp|svg|avif)$/i,
  audio: /\.(mp3|wav|ogg|m4a|flac)$/i,
  video: /\.(mp4|webm|mov|mkv)$/i,
  pdf: /\.pdf$/i,
  nota: /\.(nota|enlace)$/i,
  datos: /\.(csv|xlsx?|parquet|db|sqlite)$/i,
};

export function formatoDe(ruta: string): VisorFormato {
  for (const [formato, patron] of Object.entries(FORMATOS)) {
    if (patron.test(ruta)) return formato as VisorFormato;
  }
  return 'texto';
}

export function urlVisorBiblioteca(ruta: string): string {
  return `/biblioteca/visor?ruta=${encodeURIComponent(ruta)}`;
}
