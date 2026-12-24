"use client";

/**
 * /senales — PÁGINA "SEÑALES" (Adenda 99b).
 * ============================================================================
 * Accesible desde el hub de conexiones (pestaña «Señales») y agregable al dock.
 * Muestra todas las antenas de emisión/recepción de la neurona autodetectadas
 * en tiempo real + el radar de los nodos reales de la malla, con accesos a la
 * Red Mesh y a las configuraciones de cada tipo de conexión. Cuerpo en
 * <SignalsCenter/> para montarse con paridad también dentro del hub.
 *
 * RN5: la página hereda en <SignalsCenter/> las tres capacidades nuevas —
 * transporte BWP (RN3), PanelInferencia (RN1/RN2) y voz de borde
 * supertonic/1.58 local (RN4) — y mantiene el arranque del subsistema mesh.
 * Sin ajustes persistentes nuevos: solo claves `starseed.*` ya existentes.
 */

import { useEffect } from "react";
import { SignalsCenter } from "@/components/mesh/signals-center";
import { LimiteDeFallo } from "@/components/sistema/limite-de-fallo"; // SEN1128
import { startMeshSubsystem } from "@/ai/astraura/mesh";

export default function SenalesPage() {
  useEffect(() => {
    startMeshSubsystem();
  }, []);

  return (
    <main className="min-h-screen w-full max-w-full overflow-x-clip px-3 pb-6 pt-[calc(1.5rem+env(safe-area-inset-top,0px))] sm:px-4 sm:pb-8 sm:pt-[calc(2rem+env(safe-area-inset-top,0px))] md:px-8">
      <div className="mx-auto w-full min-w-0 max-w-4xl">
        <LimiteDeFallo seccion="senales"><SignalsCenter embedded={false} compact={false} /></LimiteDeFallo>
      </div>
    </main>
  );
}
