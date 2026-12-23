/**
 * tipos — Definiciones de tipos puras para Edificios (EDI1205A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

export type AmbitoEdificio =
  | "genesis"
  | "poligenesis"
  | "metagenesis"
  | "libre"
  | "pagina"
  | "grupo"
  | "comunidad"
  | "entidad"
  | "organizacion"
  | "proyecto"
  | "evento"
  | "publicacion";

export const AMBITOS_ENTIDAD = [
  "pagina",
  "grupo",
  "comunidad",
  "entidad",
  "organizacion",
  "proyecto",
  "evento",
  "publicacion",
] as const satisfies readonly AmbitoEdificio[];

export type TipoVinculo = "contiene" | "sincroniza" | "alimenta" | "ejecuta" | "refleja";

export type FuncionPiso =
  | "contenidos"
  | "nodos"
  | "servidores"
  | "recursos"
  | "operaciones"
  | "desarrollo"
  | "comunidad"
  | "libre";

export type VistaPiso = "2d" | "3d" | "4d";

export type CapaTransmision =
  | "organos"
  | "neuronas"
  | "nodos"
  | "agentes"
  | "procesos"
  | "senales";

export type TipoOrigenDestino = "piso" | "cerebro" | "carpeta" | "archivo" | "edificio";

export type NivelPermiso = "publico" | "privado" | "grupo";

export interface PermisoPiso {
  ver: NivelPermiso;
  editar: NivelPermiso;
  ejecutar: NivelPermiso;
}

export const PERMISOS_POR_DEFECTO: PermisoPiso = {
  ver: "privado",
  editar: "privado",
  ejecutar: "privado",
};

export interface PiezaEjecutable {
  id: string;
  pisoId: string;
  nombre: string;
  tipo: "comando" | "programa" | "bot" | "agente" | "cerebro";
  comando: string;
  permiso: NivelPermiso;
  creadoEn: number;
}

export interface CarpetaDinamica {
  id: string;
  pisoId: string;
  nombre: string;
  fuente: string;
  formato: string;
  creadoEn: number;
}

export interface ArchivoDinamico {
  id: string;
  carpetaId: string;
  nombre: string;
  fuente: string;
  formato: string;
  creadoEn: number;
}

export interface OrigenDestino {
  tipo: TipoOrigenDestino;
  id: string;
}

export interface Vinculo {
  id: string;
  tipo: TipoVinculo;
  origen: OrigenDestino;
  destino: OrigenDestino;
  creadoEn: number;
}

export interface AsignacionPiso {
  nodosIds: string[];
  neuronasIds: string[];
  capaTransmision: CapaTransmision;
}

export interface Piso {
  id: string;
  edificioId: string;
  nombre: string;
  funcion: FuncionPiso;
  descripcion: string;
  carpetas: CarpetaDinamica[];
  archivos: ArchivoDinamico[];
  piezas: PiezaEjecutable[];
  permisos: PermisoPiso;
  asignacion: AsignacionPiso;
  vista: VistaPiso;
  creadoEn: number;
  actualizadoEn: number;
}

export interface Edificio {
  id: string;
  nombre: string;
  descripcion: string;
  dueno: string;
  ambito: AmbitoEdificio;
  pisos: Piso[];
  vinculos: Vinculo[];
  creadoEn: number;
  actualizadoEn: number;
}

export interface ContextoPermisos {
  usuarioId?: string;
  esDueno?: boolean;
  gruposUsuario?: string[];
}
