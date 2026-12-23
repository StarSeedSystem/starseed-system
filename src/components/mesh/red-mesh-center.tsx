"use client";

/**
 * RedMeshCenter — CUERPO REUTILIZABLE del centro de la Red Mesh (Adenda 99).
 * ============================================================================
 * Extraído de la página /red-mesh para poder MONTARLO en dos sitios con paridad
 * total: (1) la página completa /red-mesh, y (2) la pestaña «Internet» del hub
 * de conexiones. Compone los mismos paneles reales (mapa 3D, control de malla,
 * antenas/bandas, privacidad, peers) — cero duplicación.
 *
 *   · `embedded` = dentro del hub (sin <main>/cabecera grande de página).
 *   · `showMap`  = incluir el mapa 3D (WebGL). Desactivable en superficies
 *     ligeras (p. ej. el popover compacto de la barra superior).
 */

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppWindow, RadioTower, Settings2, ExternalLink } from "lucide-react";
import { MeshControlPanel } from "@/components/mesh/mesh-control-panel";
import { MapaSenales } from "@/components/mesh/mapa-senales/mapa-senales";
import { DetectedSignalsPanel } from "@/components/mesh/detected-signals-panel";
import { AntennasPanel } from "@/components/mesh/antennas-panel";
import { MeshPrivacyPanel } from "@/components/mesh/mesh-privacy-panel";
import { PeersPanel } from "@/components/mesh/peers-panel";
import { MeshStatusChip } from "@/components/mesh/mesh-status-chip";
import { CamrPanel } from "@/components/mesh/camr-panel";
import { startMeshSubsystem } from "@/ai/astraura/mesh";
// Malla de neuronas (Ola 366): dispositivos StarSeed auto-vinculados por
// WebRTC — DISTINTO de los peers de radio LoRa que pinta PeersPanel arriba.
import { PanelAppsPrestables } from "@/components/apps-remotas/panel-apps-prestables";
import { MallaNeuronasPanel } from "@/components/network/malla-neuronas-panel";
import { crearAdaptadorMeshtastic, crearAdaptadorSimulado, crearAdaptadorAgente } from "@/ai/astraura/mesh/camr/enlaces";
import { CONFIG_DEFECTO, crearEstado, cicloBucle, registrarDecision, medirTodos, pasoRecomendar } from "@/ai/astraura/mesh/camr/bucle";
import type { EstadoBucle, EntradaBucle } from "@/ai/astraura/mesh/camr/bucle";

export interface RedMeshCenterProps {
  /** Montado dentro del hub (sin cabecera grande de página). */
  embedded?: boolean;
  /** Incluir el mapa 3D (WebGL). Por defecto true. */
  showMap?: boolean;
  /**
   * Mostrar el panel de privacidad de la malla. Por defecto true. Se pone en
   * false cuando se embebe dentro de Señales, donde la privacidad ya vive en el
   * panel maestro de conectividad (evita duplicar ajustes · Adenda 101).
   */
  showPrivacy?: boolean;
  /** Ocultar la cabecera interna (cuando ya hay una pestaña «Red Mesh» encima). */
  hideHeader?: boolean;
}

export function RedMeshCenter({ embedded = false, showMap = true, showPrivacy = true, hideHeader = false }: RedMeshCenterProps) {
  const [camrEstado] = useState<EstadoBucle>(() => crearEstado(CONFIG_DEFECTO));

  useEffect(() => {
    startMeshSubsystem();
  }, []);

  return (
    <div className={embedded ? "space-y-4" : "mx-auto max-w-5xl space-y-4"}>
      {/* Cabecera: completa en página, compacta cuando va embebida en el hub.
          Se oculta si una pestaña «Red Mesh» ya la envuelve (hideHeader). */}
      {hideHeader ? null : embedded ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-white/85">
            <RadioTower className="h-4 w-4 text-emerald-300" /> Centro de la Red Mesh P2P
          </h2>
          <div className="flex items-center gap-2">
            <MeshStatusChip link={false} />
            <Link
              href="/red-mesh"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-200 transition-colors duration-200 hover:bg-emerald-500/20"
            >
              <ExternalLink className="h-3 w-3" /> Abrir a pantalla completa
            </Link>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-emerald-50">
              <RadioTower className="h-6 w-6 text-emerald-300" /> Red Mesh P2P
            </h1>
            <p className="mt-1 text-sm text-white/50">
              La malla soberana de StarSeed: radios LoRa libres, sin operadores. Mapa vivo, antenas,
              bandas inteligentes, privacidad y todos los peers — de esta neurona y de tu cuenta.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <MeshStatusChip link={false} />
            <Link
              href="/agent?tab=personalidades"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-white/70 transition-colors duration-200 hover:border-emerald-400/40 hover:text-white"
            >
              <Settings2 className="h-3 w-3" /> Reglas por neurona
            </Link>
          </div>
        </div>
      )}

      {/* 1 · MAPA 3D DE SEÑALES REALES: el Mapa 3D de neuronas activas y el Radar de
          señales reales fundidos en un solo instrumento. Todo lo que esta neurona
          oye —nodos LoRa por RF, faros del relé, neuronas de la cuenta con su enlace
          P2P, portadora IP, BLE y puertos serie— con su RANGO DE PRECISIÓN, en
          perspectiva y con filtros, lista y ficha. Incluye la vista de radar plano
          (también como red de seguridad si WebGL no está disponible). */}
      {showMap ? (
        <>
          <MapaSenales />
          {/* Inventario por familia de antena, con las acciones reales de cada una */}
          <DetectedSignalsPanel />
        </>
      ) : (
        /* Superficies ligeras (sin WebGL): el mapa fusionado en vista plana compacta + inventario. */
        <section>
          <h2 className="sr-only">Mapa de señales reales</h2>
          <div className="grid gap-3 xl:grid-cols-2">
            <MapaSenales compacto soloPlano />
            <DetectedSignalsPanel />
          </div>
        </section>
      )}

      {/* 3 · Conexiones (panel completo reutilizado) */}
      <MeshControlPanel />

      {/* 4 · Antenas y bandas + 5 · Privacidad + CAMR (enrutamiento cognitivo) */}
      <div className="grid gap-3 xl:grid-cols-2">
        <AntennasPanel />
        <section className="rounded-2xl border border-white/10 bg-black/20 p-3">
          <CamrPanel embedded />
        </section>
      </div>

      {/* 6 · Peers y routers (radio LoRa — hardware físico) */}
      <PeersPanel />

      {/* 7 · Dispositivos StarSeed (Ola 366): WebRTC entre neuronas de la cuenta +
          radar de otras cuentas. Separado a propósito del bloque de arriba: NO
          usa radio, solo tu cuenta como buzón de señalización. */}
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white/85">
          <RadioTower className="h-4 w-4 text-sky-300" /> Dispositivos StarSeed (malla, sin radio)
        </h2>
        <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
          <MallaNeuronasPanel />
        </div>
      </section>

      {/* 8 · Apps entre neuronas (UNI1223A): usar aquí las que corren en otra, y elegir cuáles presta esta. */}
      <section>
        <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-white/85">
          <AppWindow className="h-4 w-4 text-sky-300" /> Apps entre tus neuronas
        </h2>
        <div className="rounded-2xl border border-white/10 bg-black/20 p-3">
          <PanelAppsPrestables />
        </div>
      </section>
    </div>
  );
}

export default RedMeshCenter;
