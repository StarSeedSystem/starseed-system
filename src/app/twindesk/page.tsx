"use client";

/**
 * Página TwinDesk — Panel de control unificado multiplataforma.
 * ============================================================
 * Integra TwinDesk (https://github.com/InukaAsith/TwinDesk) en StarSeed OS.
 * GPL-3.0: enlaza a releases oficiales, no incluye código.
 */

import { TwinDeskPanel } from "@/components/control-remoto/twindesk-panel";

export default function TwinDeskPage() {
  return (
    <main className="min-h-dvh bg-black p-4 md:p-6">
      <div className="max-w-6xl mx-auto">
        <TwinDeskPanel />
      </div>
    </main>
  );
}