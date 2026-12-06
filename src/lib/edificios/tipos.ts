/**
 * tipos — Tipos puros para Edificios (2026-12-05).
 * ═══════════════════════════════════════════════════════════════════════════
 * Modelo de datos para edificios, pisos, vínculos, piezas ejecutables y permisos.
 * Sin red, sin node:*, probado sin navegador.
 */

export type AmbitoEdificio = "genesis" | "poligenesis" | "metagenesis" | "libre";

export type FuncionPiso =
  | "contenidos"
  | "nodos-y-servidores"
  | "recursos"
  | "operaciones"
  | "desarrollo"
  | "comunidad"
  | "libre";

export type TipoVinculo = "contiene" | "sincroniza" | "alimenta" | "ejecuta" | "refleja";

export type TipoPiezaEjecutable = "comando" | "programa" | "bot" | "agente" | "cerebro";

export type TipoPermiso = "publico" | "privado" | "grupos";

export type VistaPiso = "2d" | "3d" | "4d";

export interface PermisoPiso {
  ver: TipoPermiso;
  editar: TipoPermiso;
  ejecutar: TipoPermiso;
  gruposVer?: string[];
  gruposEditar?: string[];
  gruposEjecutar?: string[];
}

export interface PiezaEjecutable {
  id: string;
  nombre: string;
  tipo: TipoPiezaEjecutable;
  descripcion: string;
  permiso: PermisoPiso;
  configuracion: Record<string, unknown>;
  creadoEn: number;
  actualizadoEn: number;
}

export interface CarpetaDinamica {
  id: string;
  nombre: string;
  fuente: string;
  formato: string;
  descripcion: string;
  creadoEn: number;
  actualizadoEn: number;
}

export interface Piso {
  id: string;
  edificioId: string;
  nombre: string;
  descripcion: string;
  funcion: FuncionPiso;
  carpetas: CarpetaDinamica[];
  piezas: PiezaEjecutable[];
  permiso: PermisoPiso;
  asignacionNodos: string[];
  asignacionNeuronas: string[];
  capaTransmision: string;
  vista: VistaPiso;
  creadoEn: number;
  actualizadoEn: number;
}

export interface Vinculo {
  id: string;
  tipo: TipoVinculo;
  origenTipo: "piso" | "cerebro" | "carpeta" | "archivo" | "edificio";
  origenId: string;
  destinoTipo: "piso" | "cerebro" | "carpeta" | "archivo" | "edificio";
  destinoId: string;
  descripcion: string;
  creadoEn: number;
}

export interface Edificio {
  id: string;
  duenio: string;
  nombre: string;
  descripcion: string;
  ambito: AmbitoEdificio;
  pisos: Piso[];
  vinculos: Vinculo[];
  creadoEn: number;
  actualizadoEn: number;
}

export const PERMISO_POR_DEFECTO: PermisoPiso = {
  ver: "privado",
  editar: "privado",
  ejecutar: "privado",
};

export const FUNCIONES_PISO: ReadonlyArray<{
  id: FuncionPiso;
  etiqueta: string;
  descripcion: string;
  colorPorDefecto: string;
}> = [
  {
    id: "contenidos",
    etiqueta: "Contenidos",
    descripcion: "Administración de páginas, posts, biblioteca y medios.",
    colorPorDefecto: "#38bdf8",
  },
  {
    id: "nodos-y-servidores",
    etiqueta: "Nodos y servidores",
    descripcion: "Gestión de infraestructura, Mac, A1, Maggabox, Cloudroom, nube.",
    colorPorDefecto: "#a855f7",
  },
  {
    id: "recursos",
    etiqueta: "Recursos",
    descripcion: "Presupuesto, almacenamiento, cuotas y activos compartidos.",
    colorPorDefecto: "#34d399",
  },
  {
    id: "operaciones",
    etiqueta: "Operaciones",
    descripcion: "Colas, agentes, medios, puertas de publicación y versiones.",
    colorPorDefecto: "#fbbf24",
  },
  {
    id: "desarrollo",
    etiqueta: "Desarrollo",
    descripcion: "Código, pruebas, pipelines, entornos y despliegues.",
    colorPorDefecto: "#f472b6",
  },
  {
    id: "comunidad",
    etiqueta: "Comunidad",
    descripcion: "Grupos, eventos, gobernanza y participación.",
    colorPorDefecto: "#22c55e",
  },
  {
    id: "libre",
    etiqueta: "Libre",
    descripcion: "Piso personalizable sin función predefinida.",
    colorPorDefecto: "#f97316",
  },
];

export const TIPOS_VINCULO: ReadonlyArray<{
  id: TipoVinculo;
  etiqueta: string;
  descripcion: string;
}> = [
  { id: "contiene", etiqueta: "Contiene", descripcion: "El origen contiene al destino (jerarquía lógica)." },
  { id: "sincroniza", etiqueta: "Sincroniza", descripcion: "El origen y el destino se mantienen sincronizados." },
  { id: "alimenta", etiqueta: "Alimenta", descripcion: "El origen alimenta datos al destino." },
  { id: "ejecuta", etiqueta: "Ejecuta", descripcion: "El origen ejecuta al destino (comando, agente, cerebro)." },
  { id: "refleja", etiqueta: "Refleja", descripcion: "El origen refleja/vista del destino." },
];

export const VISTAS_PISO: ReadonlyArray<{ id: VistaPiso; etiqueta: string; descripcion: string }> = [
  { id: "2d", etiqueta: "2D", descripcion: "Tableros: tablas, gráficas y pizarras con información dinámica." },
  { id: "3d", etiqueta: "3D", descripcion: "Interconexiones y sincronizaciones en tiempo real (motor Multiverso 5D)." },
  { id: "4d", etiqueta: "4D", descripcion: "Recorrido animado tipo videojuego con AR/VR (StarSeed XR)." },
];

export function funcionMeta(funcion: FuncionPiso) {
  return FUNCIONES_PISO.find((f) => f.id === funcion) ?? FUNCIONES_PISO[0];
}

export function tipoVinculoMeta(tipo: TipoVinculo) {
  return TIPOS_VINCULO.find((t) => t.id === tipo) ?? TIPOS_VINCULO[0];
}

export function vistaMeta(vista: VistaPiso) {
  return VISTAS_PISO.find((v) => v.id === vista) ?? VISTAS_PISO[0];
}