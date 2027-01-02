// StarSeed OS — Centro de Creación · Herramientas nativas de la Biblioteca
// Módulo PURO: sin red, sin disco, sin `node:*`, sin React. ≤120 líneas.

export type AreaCentroCreacion = "diseno" | "foto" | "video" | "audio" | "3d" | "pizarras";
export type ModoAperturaNativa = "web-incrustada" | "lanzador-nativo" | "cli-servidor";

export interface HerramientaNativa {
  readonly id: string;
  readonly nombre: string;
  readonly areas: readonly AreaCentroCreacion[];
  readonly modoApertura: ModoAperturaNativa;
  readonly instalada: boolean;
  readonly fichaBiblioteca: string;
}

export const HERRAMIENTAS_NATIVAS: readonly HerramientaNativa[] = [
  {
