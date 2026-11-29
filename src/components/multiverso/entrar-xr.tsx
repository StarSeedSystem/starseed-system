'use client';

/**
 * Botón «Entrar en XR» para la página Multiverso 5D (MV1125V).
 * Solo aparece en aparatos que soportan XR (memoria de Alex: nada de botón donde no se puede).
 * Reutiliza la lógica pura de texto-entrada y useCapacidadesXR del shell XR.
 */

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { Glasses } from 'lucide-react';
import { PERFILES } from '@/lib/xr/calidad-perfiles';
import type { ModoXR } from '@/lib/xr/tipos';
import { mensajeErrorXR } from '@/components/vivo/espacial/use-sesion-xr';
import { useCapacidadesXR } from '@/components/xr/shell/use-capacidades-xr';
import { decidirEntradaXR, etiquetaBotonUnico, debeMostrarFlotante, debeMostrarAvisoInsertado } from './entrar-xr.pure';

const PERFIL = PERFILES.media;

type Fase = 'listo' | 'entrando' | 'error';

function clasesBoton(variante: 'flotante' | 'insertado'): string {
  const base =
    'cursor-pointer inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm ' +
    'font-medium text-[#F5F7FF] border border-white/15 shadow transition duration-150 ' +
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#39FF14]/70 ' +
    'disabled:cursor-not-allowed disabled:opacity-60';
  const fondo = variante === 'flotante' ? 'bg-[#0E101E] hover:bg-[#060814]' : 'bg-[#0E101E]/90 hover:bg-[#0E101E]';
  const sitio = variante === 'flotante' ? 'fixed bottom-4 right-4 z-50' : '';
  return `${sitio} ${base} ${fondo}`.trim();
}

function pedirSesion(almacen: { enterAR(): Promise<unknown>; enterVR(): Promise<unknown> }, modo: 'vr-inmersivo' | 'ar-passthrough' | 'ar-mano'): Promise<unknown> {
  return modo === 'vr-inmersivo' ? almacen.enterVR() : almacen.enterAR();
}

export interface EntrarXRProps {
  /** Modo preferido; 'auto' deja elegir al aparato. */
  modoPreferido?: ModoXR | 'auto';
  /** 'flotante' = esquina inferior derecha; 'insertado' = dentro de la página. */
  variante?: 'flotante' | 'insertado';
  /** Se avisa cuando la sesión se abrió. */
  alEntrar?: (modo: 'vr-inmersivo' | 'ar-passthrough' | 'ar-mano') => void;
}

export function EntrarXR({ modoPreferido = 'auto', variante = 'insertado', alEntrar }: EntrarXRProps) {
  const { estado, datos, capacidades, plan } = useCapacidadesXR({ modo: modoPreferido === 'vr-inmersivo' ? 'vr-inmersivo' : modoPreferido === 'ar-passthrough' ? 'ar-passthrough' : 'auto' });
  const [fase, setFase] = useState<Fase>('listo');
  const [error, setError] = useState<string | null>(null);

  const resultado = decidirEntradaXR({
    capacidades,
    plan,
    sondeando: estado === 'sondeando',
    sinSeguro: !datos.seguro,
    modoPreferido,
  });

  const entrar = useCallback(
    async (m: 'vr-inmersivo' | 'ar-passthrough' | 'ar-mano') => {
      setFase('entrando');
      setError(null);
      try {
        const { obtenerAlmacenXR } = await import('@/components/xr/shell/almacen-xr');
        const almacen = await obtenerAlmacenXR({ perfil: PERFIL, capacidades });
        const sesion = await pedirSesion(almacen, m);
        if (!sesion) throw new Error('No se pudo abrir la sesión inmersiva.');
        setFase('listo');
        alEntrar?.(m);
      } catch (e) {
        setError(mensajeErrorXR(e));
        setFase('error');
      }
    },
    [capacidades, alEntrar],
  );

  const hayModoInmersivo = resultado.hayModoInmersivo;
  const mostrarFlotante = variante === 'flotante' && debeMostrarFlotante(hayModoInmersivo);
  const mostrarAviso = variante === 'insertado' && debeMostrarAvisoInsertado(resultado.aviso, hayModoInmersivo);

  if (variante === 'flotante' && !mostrarFlotante) return null;
  if (estado === 'sondeando' && variante === 'insertado' && resultado.botones.length === 0 && !resultado.aviso) return null;

  return (
    <div
      className={variante === 'flotante' ? 'fixed bottom-4 right-4 z-50 flex flex-col items-end gap-2' : 'flex flex-wrap items-center gap-3'}
      data-testid="entrar-xr-multiverso"
    >
      {resultado.botones.map((b) => (
        <button
          key={b.modo}
          type="button"
          aria-label={b.etiqueta}
          title={b.descripcion}
          disabled={fase === 'entrando'}
          onClick={() => void entrar(b.modo)}
          className={clasesBoton(variante)}
        >
          <Glasses className="h-4 w-4 shrink-0" aria-hidden="true" />
          {fase === 'entrando' ? 'Entrando…' : b.etiqueta}
        </button>
      ))}
      {mostrarAviso && resultado.aviso !== null && (
        <p className="text-xs text-[#B9C0D8]" role="status" data-testid="aviso-entrada-xr">
          {resultado.aviso}
        </p>
      )}
      {error !== null && (
        <p className="text-xs text-[#DC143C]" role="alert" data-testid="error-entrada-xr">
          {error}
        </p>
      )}
      {error !== null && (
        <Link
          href="/xr/diagnostico"
          className="cursor-pointer text-xs text-[#B9C0D8] underline underline-offset-2 hover:text-[#F5F7FF]"
          data-testid="enlace-diagnostico-xr"
        >
          Diagnóstico del visor
        </Link>
      )}
    </div>
  );
}

export default EntrarXR;