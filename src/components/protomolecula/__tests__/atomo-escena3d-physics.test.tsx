import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

vi.mock("@/lib/protomolecula/atomos/escena3d", () => ({
  FORMAS_ESCENA3D: ["esfera", "cubo", "toroide"],
  leerEscena3d: vi.fn(() => ({
    forma: "esfera",
    escala: 1,
    tono: 280,
    malla: false,
    rotacion: 0.5,
    distancia: 5,
    fov: 50,
    luz: 1,
    angulo: 0.5,
  })),
  posicionLuz3d: vi.fn(() => [1, 2, 3]),
}));

vi.mock("@/lib/physics", () => ({
  RapierPhysics: ({ children }: { children: React.ReactNode }) => <div data-testid="rapier-physics">{children}</div>,
  RapierRigidBody: ({ children }: { children: React.ReactNode }) => <div data-testid="rapier-rigidbody">{children}</div>,
  RapierCollider: () => <div data-testid="rapier-collider" />,
}));

vi.mock("@react-three/fiber", () => ({
  Canvas: ({ children }: { children: React.ReactNode }) => <div data-testid="r3f-canvas">{children}</div>,
  useFrame: vi.fn(),
  useThree: vi.fn(() => ({
    camera: { fov: 50, position: { set: vi.fn() }, lookAt: vi.fn(), updateProjectionMatrix: vi.fn() },
    invalidate: vi.fn(),
  })),
}));

vi.mock("@react-three/drei", () => ({
  OrbitControls: () => <div data-testid="orbit-controls" />,
}));

describe("VistaEscena3d — interruptor de físicas Rapier", () => {
  it("renderiza sin físicas por defecto", async () => {
    const { VistaEscena3d } = await import("../atomo-escena3d");
    render(<VistaEscena3d atomoId="test" valores={{}} />);

    expect(screen.getByTestId("r3f-canvas")).toBeInTheDocument();
    expect(screen.queryByTestId("rapier-physics")).not.toBeInTheDocument();
  });

  it("muestra botón de físicas en la esquina", async () => {
    const { VistaEscena3d } = await import("../atomo-escena3d");
    render(<VistaEscena3d atomoId="test" valores={{}} />);

    const boton = screen.getByRole("button", { name: /activar físicas rapier/i });
    expect(boton).toBeInTheDocument();
    expect(boton).not.toBeDisabled();
  });

  it("alterna físicas al hacer clic en el botón", async () => {
    const { VistaEscena3d } = await import("../atomo-escena3d");
    render(<VistaEscena3d atomoId="test" valores={{}} />);

    const boton = screen.getByRole("button", { name: /activar físicas rapier/i });
    expect(boton).toHaveTextContent("Físicas");

    await act(async () => {
      fireEvent.click(boton);
    });

    expect(screen.getByTestId("rapier-physics")).toBeInTheDocument();
    expect(screen.getByTestId("rapier-rigidbody")).toBeInTheDocument();
    expect(screen.getByTestId("rapier-collider")).toBeInTheDocument();

    const botonActivo = screen.getByRole("button", { name: /desactivar físicas rapier/i });
    expect(botonActivo).toHaveTextContent("Físicas");
  });

  it("desactiva físicas y vuelve al estado original", async () => {
    const { VistaEscena3d } = await import("../atomo-escena3d");
    render(<VistaEscena3d atomoId="test" valores={{}} />);

    const boton = screen.getByRole("button", { name: /activar físicas rapier/i });
    await act(async () => {
      fireEvent.click(boton);
    });
    expect(screen.getByTestId("rapier-physics")).toBeInTheDocument();

    const botonActivo = screen.getByRole("button", { name: /desactivar físicas rapier/i });
    await act(async () => {
      fireEvent.click(botonActivo);
    });

    expect(screen.queryByTestId("rapier-physics")).not.toBeInTheDocument();
  });

  it("respeta prefers-reduced-motion: desactiva botón y no permite activar físicas", async () => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const originalMatches = mq.matches;

    Object.defineProperty(mq, "matches", { value: true, configurable: true });
    mq.dispatchEvent(new Event("change"));

    const { VistaEscena3d } = await import("../atomo-escena3d");
    const { unmount: unmountComp } = render(<VistaEscena3d atomoId="test" valores={{}} />);

    const boton = screen.getByRole("button", { name: /desactivado: prefers-reduced-motion/i });
    expect(boton).toBeDisabled();

    await act(async () => {
      fireEvent.click(boton);
    });

    expect(screen.queryByTestId("rapier-physics")).not.toBeInTheDocument();

    unmountComp();
    Object.defineProperty(mq, "matches", { value: originalMatches, configurable: true });
  });

  it("no muestra envoltorios Rapier cuando físicas está apagado", async () => {
    const { VistaEscena3d } = await import("../atomo-escena3d");
    render(<VistaEscena3d atomoId="test" valores={{}} />);

    expect(screen.queryByTestId("rapier-physics")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rapier-rigidbody")).not.toBeInTheDocument();
    expect(screen.queryByTestId("rapier-collider")).not.toBeInTheDocument();
  });
});