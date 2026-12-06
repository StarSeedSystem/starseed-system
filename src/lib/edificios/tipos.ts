export type AmbitEdificio = "genesis" | "poligenesis" | "metagenesis" | "libre";

export interface Permiso {
  quien: string;
  nivel: "ver" | "editar" | "ejecutar";
}

export interface Piso {
  id: string;
  nombre: string;
  funcion: FuncionPiso;
  piezas: string[];
  vistas: VistaPiso[];
  permisos: Permiso[];
  asignacion: AsignacionPiso;
  descripcion?: string;
}

export interface Vínculo {
  id: string;
  origenId: string;
  destinoId: string;
  tipo: TipoVinculo;
  peso?: number;
  metadata?: Record<string, unknown>;
}

export type TipoVinculo = "contiene" | "sincroniza" | "alimenta" | "ejecuta" | "refleja";

export interface Pieza {
  id: string;
  nombre: string;
  tipo: TipoPieza;
  permisos?: Permiso[];
  contenido?: unknown;
}

export type TipoPieza = "carpeta" | "archivo" | "ejecutable" | "recurso";

export type VistaPiso = {
  tipo: "2D" | "3D" | "4D";
  activo: boolean;
};

export interface AsignacionPiso {
  nodos: string[];
  neuronas: string[];
  capaTransmision: string;
}

export interface Edificio {
  id: string;
  dueño: string;
  nombre: string;
  ambito: AmbitEdificio;
  pisos: Piso[];
  vínculos: Vínculo[];
  piezas: Pieza[];
  configuracion?: Record<string, unknown>;
}

export interface EdificioGuardado {
  version: number;
  id: string;
  dueño: string;
  nombre: string;
  ambito: AmbitEdificio;
  pisos: Piso[];
  vínculos: Vínculo[];
  piezas: Pieza[];
  configuracion: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export type FuncionPiso =
  | "desarrollo"
  | "comunidad"
  | "recursos"
  | "operaciones"
  | "biblioteca"
  | "libre";