import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { TelemetriaTab } from "@/components/astraura/s158/telemetria-tab";
import { emitQuantumOrbParams } from "@/lib/aurora/quantum-orb-bus";

// La pestaña no debe tocar la red en la prueba: el backend responde «sin datos».
vi.mock("@/lib/astraura/astraura-158-client", async (original) => {
  const sinDatos = async () => ({ ok: false as const, error: "sin backend" });
  return {
    ...(await original<typeof import("@/lib/astraura/astraura-158-client")>()),
    fetchAstraura158Status: sinDatos,
    fetchAstraura158BitnetStatus: sinDatos,
    fetchAstraura158SyncTelemetry: sinDatos,
    fetchAstraura158SystemSenses: sinDatos,
    fetchAstraura158Processes: sinDatos,
  };
});

afterEach(cleanup);

describe("Telemetría 1.58 — vector visual de la orbe", () => {
  it("refleja en vivo lo que se publica en el canal `params`", async () => {
    render(<TelemetriaTab target="local" refresh={() => {}} />);

    await act(async () => {
      emitQuantumOrbParams({ turbulence: 0.91 });
    });

    expect(screen.getByRole("progressbar", { name: "Turbulencia" }).getAttribute("aria-valuenow")).toBe("91");
  });
});
