// src/app/(app)/recordatorios/page.tsx
// Página de gestión de recordatorios y tareas programadas (scheduled_tasks).
// El CRUD vive en <RecordatoriosPanel/>; aquí solo el marco de la página.
// Se envuelve en CalendarProvider para leer/escribir el mismo proveedor que
// el Hub, perfil, página, grupo, evento y cultura.
// (SUP1222A) Sin "use client": la página es de servidor para poder exportar `metadata`;
// CalendarProvider y RecordatoriosPanel ya son de cliente.

import { CalendarProvider } from "@/contexts/calendar-context";
import { RecordatoriosPanel } from "@/components/recordatorios/recordatorios-panel";

export const metadata = {
    title: "Recordatorios · StarSeed",
    description: "Crea, edita y elimina recordatorios y tareas programadas que saltan automáticamente.",
};

export default function RecordatoriosPage() {
    return (
        <CalendarProvider>
            <main className="min-h-screen px-4 py-8 md:px-8">
                <div className="mx-auto max-w-3xl">
                    <h1 className="text-2xl font-bold text-fuchsia-50">Recordatorios</h1>
                    <p className="mb-6 mt-1 text-sm text-white/50">
                        Programa avisos y tareas con fecha, hora y recurrencia. El sistema los dispara
                        solo —como notificación— cuando vencen, y reprograma los repetitivos.
                    </p>
                    <RecordatoriosPanel />
                </div>
            </main>
        </CalendarProvider>
    );
}
