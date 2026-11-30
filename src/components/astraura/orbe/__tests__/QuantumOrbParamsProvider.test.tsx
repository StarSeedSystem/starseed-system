import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QuantumOrbParamsProvider, useQuantumOrbParams, QuantumOrbParamsDisplay } from "@/components/astraura/orbe";
import { quantumOrbBus, emitQuantumOrbParams } from "@/lib/aurora/quantum-orb-bus";
import type { QuantumOrbParams } from "@/lib/aurora/quantum-orb-theme";

function TestConsumer() {
  const params = useQuantumOrbParams();
  return (
    <div data-testid="params-consumer">
      <span data-key="turbulence">{Math.round(params.turbulence * 100)}</span>
      <span data-key="spikiness">{Math.round(params.spikiness * 100)}</span>
      <span data-key="symmetry">{Math.round(params.symmetry * 100)}</span>
      <span data-key="hueShift">{Math.round(params.hueShift * 100)}</span>
      <span data-key="breath">{Math.round(params.breath * 100)}</span>
    </div>
  );
}

function getTextContent(container: HTMLElement, key: string): string {
  return container.querySelector(`[data-key="${key}"]`)?.textContent ?? "";
}

describe("QuantumOrbParamsProvider — consume params del bus", () => {
  beforeEach(() => {
    quantumOrbBus.clear("params");
    vi.useRealTimers();
  });

  it("provee params por defecto antes de cualquier emisión", () => {
    const { container } = render(
      <QuantumOrbParamsProvider>
        <TestConsumer />
      </QuantumOrbParamsProvider>
    );

    expect(getTextContent(container, "turbulence")).toBe("35");
    expect(getTextContent(container, "spikiness")).toBe("40");
    expect(getTextContent(container, "symmetry")).toBe("60");
    expect(getTextContent(container, "hueShift")).toBe("50");
    expect(getTextContent(container, "breath")).toBe("50");
  });

  it("actualiza params cuando el bus emite nuevos valores", async () => {
    const { container } = render(
      <QuantumOrbParamsProvider>
        <TestConsumer />
      </QuantumOrbParamsProvider>
    );

    emitQuantumOrbParams({ turbulence: 0.8, symmetry: 0.9 });

    await waitFor(() => {
      expect(getTextContent(container, "turbulence")).toBe("80");
      expect(getTextContent(container, "symmetry")).toBe("90");
    });

    // Otros params mantienen sus valores por defecto
    expect(getTextContent(container, "spikiness")).toBe("40");
    expect(getTextContent(container, "hueShift")).toBe("50");
    expect(getTextContent(container, "breath")).toBe("50");
  });

  it("fusiona params parciales correctamente", async () => {
    const { container } = render(
      <QuantumOrbParamsProvider>
        <TestConsumer />
      </QuantumOrbParamsProvider>
    );

    emitQuantumOrbParams({ spikiness: 0.2 });
    await waitFor(() => expect(getTextContent(container, "spikiness")).toBe("20"));

    emitQuantumOrbParams({ breath: 0.7 });
    await waitFor(() => expect(getTextContent(container, "breath")).toBe("70"));

    // Valores previos se mantienen
    expect(getTextContent(container, "turbulence")).toBe("35");
    expect(getTextContent(container, "symmetry")).toBe("60");
    expect(getTextContent(container, "hueShift")).toBe("50");
  });
});

describe("QuantumOrbParamsDisplay — renderiza vector visual", () => {
  beforeEach(() => {
    quantumOrbBus.clear("params");
    vi.useRealTimers();
  });

  it("renderiza versión compacta con valores por defecto", () => {
    const { container } = render(
      <QuantumOrbParamsProvider>
        <QuantumOrbParamsDisplay compact />
      </QuantumOrbParamsProvider>
    );

    expect(container.textContent).toContain("35%");
    expect(container.textContent).toContain("40%");
    expect(container.textContent).toContain("60%");
    expect(container.textContent).toContain("50%");
  });

  it("renderiza versión completa con barras de progreso", () => {
    const { container } = render(
      <QuantumOrbParamsProvider>
        <QuantumOrbParamsDisplay />
      </QuantumOrbParamsProvider>
    );

    const progressBars = container.querySelectorAll('[role="progressbar"]');
    expect(progressBars.length).toBe(5);
  });

  it("actualiza visualización cuando cambian los params del bus", async () => {
    const { container } = render(
      <QuantumOrbParamsProvider>
        <QuantumOrbParamsDisplay compact />
      </QuantumOrbParamsProvider>
    );

    emitQuantumOrbParams({ turbulence: 0.9, breath: 0.1 });

    await waitFor(() => {
      expect(container.textContent).toContain("90%");
      expect(container.textContent).toContain("10%");
    });
  });
});