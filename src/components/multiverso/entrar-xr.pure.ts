import type { CapacidadesXR, PlanEntrada } from '@/lib/xr/capacidades';
import type { ModoXR } from '@/lib/xr/tipos';
import { textoEntrada, soloModo, type ModoBotonXR, type TextoEntrada } from '@/components/xr/shell/texto-entrada';

export interface EntrarXROpciones {
  capacidades: CapacidadesXR;
  plan: PlanEntrada;
  sondeando?: boolean;
  sinSeguro?: boolean;
  modoPreferido?: ModoXR | 'auto';
}

export interface EntrarXRResultado {
  botones: readonly { modo: ModoBotonXR; etiqueta: string; descripcion: string }[];
  aviso: string | null;
  hayModoInmersivo: boolean;
}

/** Decide qué mostrar para el botón de entrar en XR desde el Multiverso. */
export function decidirEntradaXR(opciones: EntrarXROpciones): EntrarXRResultado {
  const { capacidades, plan, sondeando = false, sinSeguro = false, modoPreferido = 'auto' } = opciones;
  const texto = textoEntrada(capacidades, plan, sondeando, sinSeguro);
  const botonesFiltrados = soloModo(texto.botones, modoPreferido);
  return {
    botones: botonesFiltrados,
    aviso: texto.aviso,
    hayModoInmersivo: botonesFiltrados.length > 0,
  };
}

/** Etiqueta para el botón único cuando solo hay un modo disponible. */
export function etiquetaBotonUnico(botones: readonly { modo: ModoBotonXR; etiqueta: string }[]): string {
  if (botones.length === 1) return botones[0].etiqueta;
  return 'Entrar en XR';
}

/** Determina si se debe mostrar el botón flotante (esquina) vs insertado. */
export function debeMostrarFlotante(hayModoInmersivo: boolean): boolean {
  return hayModoInmersivo;
}

/** Determina si se debe mostrar el aviso en variante insertada. */
export function debeMostrarAvisoInsertado(aviso: string | null, hayModoInmersivo: boolean): boolean {
  return aviso !== null && !hayModoInmersivo;
}