import { describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({
  default: vi.fn((loader) => {
    const Component = () => null;
    Component.preload = loader;
    return Component;
  }),
}));

vi.mock("react", async () => {
  const actual = await vi.importActual("react");
  return {
    ...actual,
    useEffect: vi.fn((fn) => fn()),
    useState: vi.fn((initial) => [initial, vi.fn()]),
  };
});

describe("rapier-client — envoltorio de carga diferida", () => {
  it("exporta RapierPhysics, RapierRigidBody, RapierCollider, useRapier, isRapierAvailable", async () => {
    const mod = await import("../rapier-client");
    expect(mod.RapierPhysics).toBeDefined();
    expect(mod.RapierRigidBody).toBeDefined();
    expect(mod.RapierCollider).toBeDefined();
    expect(mod.useRapier).toBeDefined();
    expect(mod.isRapierAvailable).toBeDefined();
  });

  it("isRapierAvailable devuelve true en cliente", () => {
    const { isRapierAvailable } = require("../rapier-client");
    expect(isRapierAvailable()).toBe(true);
  });

  it("next/dynamic se llama con ssr: false para todos los componentes", async () => {
    const dynamic = (await import("next/dynamic")).default;
    await import("../rapier-client");

    const calls = dynamic.mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(3);
    calls.forEach((call) => {
      const options = call[1];
      expect(options).toBeDefined();
      expect(options.ssr).toBe(false);
    });
  });
});

describe("RapierPhysics — interruptor de física", () => {
  it("renderiza children directamente cuando enabled=false", async () => {
    const { render } = await import("@testing-library/react");
    const { RapierPhysics } = await import("../rapier-client");

    const { container } = render(<RapierPhysics enabled={false}>contenido</RapierPhysics>);
    expect(container.textContent).toBe("contenido");
  });

  it("renderiza children directamente cuando no está montado (SSR)", async () => {
    const { render } = await import("@testing-library/react");
    const { RapierPhysics } = await import("../rapier-client");

    const { container } = render(<RapierPhysics enabled={true}>contenido</RapierPhysics>);
    expect(container.textContent).toBe("contenido");
  });
});

describe("RapierRigidBody — interruptor de cuerpo rígido", () => {
  it("renderiza children directamente cuando enabled=false", async () => {
    const { render } = await import("@testing-library/react");
    const { RapierRigidBody } = await import("../rapier-client");

    const { container } = render(<RapierRigidBody enabled={false}>cuerpo</RapierRigidBody>);
    expect(container.textContent).toBe("cuerpo");
  });
});

describe("RapierCollider — interruptor de colisionador", () => {
  it("renderiza null cuando enabled=false", async () => {
    const { render } = await import("@testing-library/react");
    const { RapierCollider } = await import("../rapier-client");

    const { container } = render(<RapierCollider shape="ball" enabled={false} />);
    expect(container.firstChild).toBeNull();
  });

  it("renderiza null cuando no está montado (SSR)", async () => {
    const { render } = await import("@testing-library/react");
    const { RapierCollider } = await import("../rapier-client");

    const { container } = render(<RapierCollider shape="ball" enabled={true} />);
    expect(container.firstChild).toBeNull();
  });
});