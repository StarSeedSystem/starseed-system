// @vitest-environment jsdom
/**
 * CDA1217F · Control directo de Astraura (Freefall) — pruebas de la orbe.
 * Pulsar la orbe → control directo (escucha, compañero, modo, destino, parar).
 * Mantener la orbe → Menú StarSeed (comportamiento actual).
 */
import { act } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/astraura/astraura-158-presence", () => ({ Astraura158PresenceDot: () => null }));
vi.mock("@/ai/astraura/router", () => ({ ROUTE_EVENT: "ss:ruta-de-prueba", lastRoute: () => null }));
vi.mock("@/lib/aurora/aurora-orb-bus", async () => {
  const actual = await vi.importActual("@/lib/aurora/aurora-orb-bus");
  return {
    ...actual,
    readOrbHidden: () => false,
    readFabEnabled: () => true,
    readOrbPosition: () => ({ xRatio: 0.9, yRatio: 0.88 }),
    setOrbHidden: vi.fn(),
    writeOrbPosition: vi.fn(),
    subscribeOrbVisibility: (cb: (h: boolean) => void) => { cb(false); return () => {}; },
    subscribeFabEnabled: (cb: (e: boolean) => void) => { cb(true); return () => {}; },
    isAuroraFullChatOpen: () => false,
    subscribeAuroraFullChat: (cb: (o: boolean) => void) => { cb(false); return () => {}; },
    AURORA_EXOCORTEX_OPEN_EVENT: "starseed:open-aurora-exocortex",
    snapXToNearestEdge: (x: number) => x < 0.5 ? 0.04 : 0.96,
    DEFAULT_ORB_POSITION: { xRatio: 0.9, yRatio: 0.88 },
  };
});
vi.mock("next/navigation", async () => {
  const actual = await import("next/navigation");
  return {
    ...actual,
    usePathname: () => "/",
    useRouter: () => ({
      push: () => {},
      replace: () => {},
      prefetch: () => {},
    }),
  };
});

import { PerimeterProvider } from "@/context/perimeter-context";
import { AuroraProvider } from "@/components/aurora/aurora-provider";
import { AuroraWidget } from "@/components/aurora/aurora-widget";
import { ControlDirectoOverlay } from "@/components/aurora/control-directo-overlay";

// jsdom no trae matchMedia
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"] });
  window.matchMedia = ((consulta: string) => ({
    matches: false,
    media: consulta,
    onchange: null,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  // Mock navigator.vibrate
  navigator.vibrate = vi.fn();
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function clickOrb() {
  const orb = screen.getByRole("button", { name: /aurora/i });
  act(() => {
    orb.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 1, clientX: 100, clientY: 100, pointerType: "mouse" }));
    orb.dispatchEvent(new PointerEvent("pointerup", { pointerId: 1, clientX: 100, clientY: 100, pointerType: "mouse" }));
  });
}

function holdOrb() {
  const orb = screen.getByRole("button", { name: /aurora/i });
  act(() => {
    orb.dispatchEvent(new PointerEvent("pointerdown", { pointerId: 2, clientX: 100, clientY: 100, pointerType: "mouse" }));
  });
  act(() => {
    vi.advanceTimersByTime(500); // LONG_PRESS_MS = 480
  });
}

describe("CDA1217F · Orbe: pulsar vs mantener", () => {
  const renderWidget = () => render(
    <AuroraProvider>
      <PerimeterProvider>
        <AuroraWidget />
      </PerimeterProvider>
    </AuroraProvider>
  );

  it("pulsar la orbe abre el overlay de control directo", async () => {
    renderWidget();
    // La orbe está presente
    expect(screen.getByRole("button", { name: /aurora/i })).toBeTruthy();

    // Pulsar (tap) la orbe
    clickOrb();

    // Debe aparecer el overlay de control directo
    expect(screen.getByText(/control directo/i)).toBeTruthy();
    expect(screen.getByText(/escuchando/i)).toBeTruthy();
    expect(screen.getByText(/compañero/i)).toBeTruthy();
    expect(screen.getByText(/modo/i)).toBeTruthy();
    expect(screen.getByText(/destino/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /parar/i })).toBeTruthy();
  });

  it("mantener la orbe abre el Menú StarSeed (comportamiento actual)", async () => {
    renderWidget();

    // Mantener (hold) la orbe
    holdOrb();

    // Debe aparecer el Menú StarSeed centrado
    expect(screen.getByText(/menú starseed/i)).toBeTruthy();
    expect(screen.getByText(/zenith/i)).toBeTruthy();
    expect(screen.getByText(/anchor/i)).toBeTruthy();
    expect(screen.getByText(/horizon/i)).toBeTruthy();
    expect(screen.getByText(/logic/i)).toBeTruthy();
  });

  it("el botón PARAR en el overlay cierra el control directo", async () => {
    renderWidget();
    clickOrb();

    // El overlay está abierto
    expect(screen.getByText(/control directo/i)).toBeTruthy();

    // Pulsar PARAR
    const btnParar = screen.getByRole("button", { name: /parar/i });
    act(() => {
      btnParar.click();
    });

    // El overlay se cierra
    expect(screen.queryByText(/control directo/i)).toBeFalsy();
  });

  it("primera vez: el control directo arranca en modo 'ensayo'", async () => {
    renderWidget();
    clickOrb();

    // Buscar el texto "Ensayo" en el badge del modo (no en la descripción)
    const badges = screen.getAllByText(/ensayo/i);
    expect(badges.length).toBeGreaterThan(0);
  });

  it("overlay muestra neurona destino (por defecto: esta neurona)", async () => {
    renderWidget();
    clickOrb();

    // Buscar el texto "Esta neurona" en el badge del destino
    const badges = screen.getAllByText(/esta neurona/i);
    expect(badges.length).toBeGreaterThan(0);
  });
});

describe("CDA1217F · ControlDirectoOverlay componente aislado", () => {
  it("renderiza con los elementos requeridos", () => {
    render(<ControlDirectoOverlay onClose={vi.fn()} />);
    // El dialog está dentro de motion.div, buscar por aria-label
    const ctrlDirecto = screen.getAllByText(/control directo/i);
    expect(ctrlDirecto.length).toBeGreaterThan(0);
    expect(screen.getByText(/escuchando/i)).toBeTruthy();
    expect(screen.getByText(/compañero/i)).toBeTruthy();
    expect(screen.getByText(/modo/i)).toBeTruthy();
    expect(screen.getByText(/destino/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /parar/i })).toBeTruthy();
  });

  it("llama a onClose al pulsar PARAR", () => {
    const onClose = vi.fn();
    render(<ControlDirectoOverlay onClose={onClose} />);
    const btnParar = screen.getByRole("button", { name: /parar/i });
    act(() => { btnParar.click(); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("muestra modo 'ensayo' por defecto", () => {
    render(<ControlDirectoOverlay onClose={vi.fn()} />);
    // Buscar el badge del modo (el que tiene clase font-mono)
    const badges = screen.getAllByText(/ensayo/i);
    const badge = badges.find(el => el.className.includes("font-mono"));
    expect(badge).toBeTruthy();
  });

  it("muestra destino 'esta neurona' por defecto", () => {
    render(<ControlDirectoOverlay onClose={vi.fn()} />);
    // Buscar el badge del destino (el que tiene clase font-mono)
    const badges = screen.getAllByText(/esta neurona/i);
    const badge = badges.find(el => el.className.includes("font-mono"));
    expect(badge).toBeTruthy();
  });
});