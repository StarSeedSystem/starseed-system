/**
 * Edificios · Lógica pura (E1).
 * ---------------------------------------------------------------------------
 * Tipos para Edificio, Piso, Vínculo y Pieza.
 * Módulo PURO: sin Supabase, sin window, sin node:* .
 * ---------------------------------------------------------------------------
 */

/* ────────────────────────────────────────────────────────────────────────── */
/// Tipos de entrada
/* ────────────────────────────────────────────────────────────────────────── */

export type Propietario =
  | "genesis"
  | "poligenesis"
  | "metagenesis"
  | "libre";

export type FuncionPiso =
  | "direccion"
  | "enjambre"
  | "pruebas"
  | "publicacion"
  | "nodos"
  | "biblioteca";

export type TipoVinculo =
  | "contiene"
  | "sincroniza"
  | "alimenta"
  | "ejecuta"
  | "refleja";

export type VistaPiso = "2d" | "3d" | "4d";

export type PermisoPieza = "publico" | "privado" | "por-grupos";

export interface Edificio {
  id: string;
  nombre: string;
  propietario: Propietario;
  pisos: readonly string[];
  createdAt: number;
}

export interface Piso {
  id: string;
  nombre: string;
  funcion: FuncionPiso;
  vista: VistaPiso;
  permisos: PermisoPieza;
  nodoAsignado: string | null;
  neuronasAsignadas: string[];
  archivoFuente: string;
  formato: string;
}

export interface Vinculo {
  id: string;
  tipo: TipoVinculo;
  origen: string; // id de piso, cerebro, carpeta o archivo
  destino: string; // id de piso, cerebro, carpeta o archivo
  activo: boolean;
}

export interface Pieza {
  id: string;
  nombre: string;
  codigo: string;
  pisoId: string;
  permiso: PermisoPieza;
}

export interface GraficoEdificios {
  edificios: readonly Edificio[];
  vinculos: readonly Vinculo[];
}