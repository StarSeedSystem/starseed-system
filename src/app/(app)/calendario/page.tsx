'use client';

export const dynamic = 'force-dynamic';

import { useSearchParams } from 'next/navigation';
import type { SincrometroMode } from '@/lib/sincrometro/types';
import { UnifiedCalendar } from '@/components/calendar/unified-calendar';

const VALID_VISTAS: SincrometroMode[] = ['gregoriano', 'astrologico', 'lunar'];

export default function CalendarioPage() {
  const searchParams = useSearchParams();
  const fecha = searchParams.get('fecha');
  const vistaParam = searchParams.get('vista');
  const vista = vistaParam && VALID_VISTAS.includes(vistaParam as SincrometroMode)
    ? (vistaParam as SincrometroMode)
    : undefined;

  return (
    <div className="flex flex-col h-screen w-full">
      <UnifiedCalendar
        showAgenda={true}
        title="Sincrómetro Unificado"
        subtitle="Tu calendario personal a pantalla completa. Mismo proveedor, mismas entradas que el Hub."
        realOnly={false}
        initialDate={fecha ?? undefined}
        initialMode={vista}
        className="flex-1"
      />
    </div>
  );
}
