import type { LecturaEspectro } from "@/lib/network/radios";
import type { FuenteEspectroInfo } from "@/lib/network/radios";

export type AptitudUso = "optima" | "apta" | "limitada" | "no-apta";

/** Lo que aporta un lector de lecturas reales del espectro a la interfaz. */
export interface LecturasEspectroEstado {
  /** Lecturas reales (medidas) o declaradas de todas las fuentes del aparato. */
  lecturas: readonly LecturaEspectro[];
  fuentes: readonly FuenteEspectroInfo[];
  /** Sube cada vez que llegan lecturas nuevas (para añadir una fila a la cascada). */
  version: number;
  ahora: number;
}

export type UsarLecturasEspectro = () => LecturasEspectroEstado;
