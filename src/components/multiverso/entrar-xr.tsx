'use client';

/**
 * Multiverso 5D · ENTRADA A XR (MV1125V). Lleva la vista de ramas al shell XR que ya
 * existe (`/xr/os`) solo cuando el aparato confirma un modo inmersivo. Mientras se
 * sondea, o en iPhone/escritorio sin WebXR, no se pinta ningún botón: nunca se promete
 * «entrar en AR» donde no se puede. La decisión vive en funciones puras, probadas aparte.
 */

import Link from 'next/link';
import { Glasses } from 'lucide-react';
import type { CapacidadesXR } from '@/lib/xr/capacidades';
import type { ModoBotonXR } from '@/components/xr/shell/texto-entrada';
import { useCapacidadesXR } from '@/components/xr/shell/use-capacidades-xr';
import { cn } from '@/lib/utils';

const INMERSIVOS: readonly ModoBotonXR[] = ['vr-inmersivo', 'ar-passthrough', 'ar-mano'];

/** El modo que este aparato sí ofrece, en el orden del OS: VR, AR con cámara y AR de móvil. */
export function modoEntradaMultiverso(c: CapacidadesXR): ModoBotonXR | null {
  return INMERSIVOS.find((m) => c.modos.includes(m)) ?? null;
}

/** Solo con el sondeo terminado y un modo inmersivo real hay botón que funcione. */
export function debeMostrarEntradaXR(estado: 'sondeando' | 'listo', c: CapacidadesXR): boolean {
  return estado === 'listo' && modoEntradaMultiverso(c) !== null;
}

/** Mismo tono que la entrada XR del OS (`texto-entrada`). */
export function etiquetaEntradaMultiverso(modo: ModoBotonXR): string {
  if (modo === 'vr-inmersivo') return 'Entrar en VR';
  if (modo === 'ar-passthrough') return 'Entrar en AR';
  return 'Ver en mi cuarto (AR)';
}

/** Ruta del shell XR existente; `vista=multiverso` es la pista para montar la escena de ramas. */
export function rutaXRRamas(modo: ModoBotonXR): string {
  const modoUrl = modo === 'vr-inmersivo' ? 'vr' : 'ar';
  return `/xr/os?modo=${modoUrl}&vista=multiverso`;
}

export interface EntrarXRProps {
  className?: string;
  /** Destino explícito; por omisión, el shell XR con el modo confirmado. */
  href?: string;
}

export function EntrarXR({ className, href }: EntrarXRProps) {
  return <Link href={href ?? '/xr/os'} className={cn(className)} />;
}

export default EntrarXR;
