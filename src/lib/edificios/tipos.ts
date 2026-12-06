/**
 * Tipos principales de Edificios (EDI1205A).
 * Lógica pura: sin Supabase, sin `window`, sin `node:*`.
 */

export type AmbitoEdificio = "genesis" | "metagenesis" | "libre";

export type FuncionPiso =
  | "contenidos"
  | "nodos"
  | "recursos"
  | "operaciones"
  | "desarrollo"
  | "comunidad"
  | "libre";

export type TipoVista = "2d" | "3d" | "4d";

export type TipoVinculo = "contiene" | "sincroniza" | "alimenta" | "ejecuta" | "refleja";

export interface Permiso {
  nivel: "privado" | "grupo" | "publico";
  grupos?: string[];
  quien?: string;
  nivelDetalle?: "ver" | "editar" | "ejecutar";
}

export interface Pieza {
  id: string;
  nombre: string;
  tipo: "ejecutable" | "dato" | "servicio" | "bot" | "agente" | "cerebro" | "archivo" | "carpeta";
  permiso: Permiso;
  ruta?: string;
  extension?: string;
  tamano?: number;
  fechaModificacion?: string;
}

export interface FuenteDinamica {
  id: string;
  nombre: string;
  tipo: "api" | "base_datos" | "archivo" | "cola" | "evento" | "mando";
  endpoint?: string;
  tabla?: string;
  archivo?: string;
  formato?: "json" | "csv" | "txt" | "xml" | "binary";
}

export interface VistaPiso {
  tipo: TipoVista;
  activa?: boolean;
  capa?: number;
}

export interface AsignacionNodo {
  nodoId: string;
  neuronas?: string[];
  capaTransmicion?: "local" | "red" | "hub";
}

export interface Piso {
  id: string;
  nombre: string;
  funcion: FuncionPiso;
  piezas: Pieza[];
  fuentes: FuenteDinamica[];
  permisos: Permiso;
  asignacion: AsignacionNodo[];
  vistas: VistaPiso[];
  creado?: string;
  actualizado?: string;
}

export type TipoObjetoVinculado = "piso" | "cerebro" | "carpeta" | "archivo" | "edificio";

export interface Vinculo {
  id: string;
  tipo: TipoVinculo;
  origenId: string;
  origenTipo?: TipoObjetoVinculado;
  destinoId: string;
  destinoTipo: TipoObjetoVinculado;
  creado?: string;
  peso?: number;
}

export interface Edificio {
  id: string;
  nombre: string;
  dueño: string;
  ambito: AmbitoEdificio;
  pisos: Piso[];
  vínculos: Vinculo[];
  creado?: string;
  actualizado?: string;
  meta?: {
    version?: number;
    migradoDesde?: string;
  };
}