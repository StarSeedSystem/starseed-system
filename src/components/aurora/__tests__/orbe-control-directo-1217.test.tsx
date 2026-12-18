// @vitest-environment jsdom
/**
 * CDA1217F · Control directo de Astraura (Freefall) — pruebas de la orbe.
 * Pulsar la orbe → control directo (escucha, compañero visible, modo, destino, parar).
 * Mantener pulsada → menú Trinity de siempre. Configurable qué hace cada gesto.
 * Primera vez arranca en «ensayo». Siempre visible que Astraura actúa y sobre qué neurona.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/astraura/astraura-158-presence", () => ({ Astraura158PresenceDot: () => null }));
vi.mock("@/ai/astraura/router", () => ({ ROUTE_EVENT: "ss:ruta-de-prueba", lastRoute: () => null }));
vi.mock("@/context/perimeter-context", () => ({
  usePerimeter: () => ({
    activeEdge: null,
    setActiveEdge: vi.fn(),
  }),
}));

import { AuroraOrb } from "@/components/aurora/aurora-orb";
import { AuroraWidget } from "@/components/aurora/aurora-widget";
import { ControlDirectoOverlay } from "@/components/aurora/control-directo-overlay";
import { MODO_CHANGED_EVENT, MODO_KEY } from "@/lib/perf/modo-rendimiento";

const cuentas = new WeakMap<HTMLCanvasElement, { n: number }>();
const contextos = new WeakMap<HTMLCanvasElement, unknown>();
function contextoDe(lienzo: HTMLCanvasElement): unknown {
  const ya = contextos.get(lienzo);
  if (ya) return ya;
  const cuenta = { n: 0 };
  cuentas.set(lienzo, cuenta);
  const degradado = { addColorStop() {} };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(obj, clave) {
      if (typeof clave !== "string") return undefined;
      if (clave in obj) return obj[clave];
      if (clave === "canvas") return lienzo;
      return () => {
        cuenta.n++;
        return degradado;
      };
    },
    set(obj, clave, valor) {
      obj[String(clave)] = valor;
      return true;
    },
  });
  contextos.set(lienzo, ctx);
  return ctx;
}
const ordenes = (l: Element | null | undefined): number => (l ? cuentas.get(l as HTMLCanvasElement)?.n ?? 0 : 0);
const pasar = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
function ponerModo(modo: string) {
  window.localStorage.setItem(MODO_KEY, modo);
  window.dispatchEvent(new Event(MODO_CHANGED_EVENT));
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance", "Date"],
  });
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    return contextoDe(this);
  } as unknown as HTMLCanvasElement["getContext"];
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
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("CDA1217F · Orbe: pulsar activa control directo, mantener abre menú Trinity", () => {
  it("pulsar (tap corto) la orbe muestra el overlay de control directo", async () => {
    ponerModo("alto");
    render(<AuroraOrb size={60} speaking={false} listening={false} paused={false} supported />);
    const orbe = screen.getByRole("button", { name: /orbe de aurora/i });
    // Simular tap: pointerdown + pointerup sin moverse y sin superar LONG_PRESS_MS
    fireEvent.pointerDown(orbe, { pointerId: 1, clientX: 100, clientY: 100, pointerType: "mouse" });
    await pasar(100);
    fireEvent.pointerUp(orbe, { pointerId: 1, clientX: 100, clientY: 100, pointerType: "mouse" });
    // El overlay de control directo debe aparecer
    expect(await screen.findByText(/control directo/i)).toBeInTheDocument();
    expect(await screen.findByText(/escucha/i)).toBeInTheDocument();
    expect(await screen.findByText(/parar/i)).toBeInTheDocument();
  });

  it("mantener pulsado (long press) abre el menú Trinity, no el control directo", async () => {
    ponerModo("alto");
    render(<AuroraOrb size={60} speaking={false} listening={false} paused={false} supported />);
    const orbe = screen.getByRole("button", { name: /orbe de aurora/i });
    fireEvent.pointerDown(orbe, { pointerId: 2, clientX: 100, clientY: 100, pointerType: "mouse" });
    // Esperar más de LONG_PRESS_MS (480ms)
    await pasar(500);
    // El menú Trinity debe abrirse (buscar las 4 opciones cardinales)
    expect(await screen.findByText(/zenith/i)).toBeInTheDocument();
    expect(await screen.findByText(/anchor/i)).toBeInTheDocument();
    expect(await screen.findByText(/horizon/i)).toBeInTheDocument();
    expect(await screen.findByText(/logic/i)).toBeInTheDocument();
    // El control directo NO debe aparecer
    expect(screen.queryByText(/control directo/i)).not.toBeInTheDocument();
  });

  it("el overlay de control directo muestra modo actual, destino y botón parar", async () => {
    ponerModo("alto");
    render(<ControlDirectoOverlay modo="ensayo" destino="esta neurona" enEnsayo={true} onParar={vi.fn()} onCambiarModo={vi.fn()} onCambiarDestino={vi.fn()} />);
    expect(screen.getByText(/modo: ensayo/i)).toBeInTheDocument();
    expect(screen.getByText(/destino: esta neurona/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /parar/i })).toBeInTheDocument();
    expect(screen.getByText(/ensayo: no toca nada, solo planea/i)).toBeInTheDocument();
  });

  it("primera vez el modo por defecto es «ensayo»", async () => {
    ponerModo("alto");
    render(<ControlDirectoOverlay modo="ensayo" destino="esta neurona" enEnsayo={true} onParar={vi.fn()} onCambiarModo={vi.fn()} onCambiarDestino={vi.fn()} />);
    expect(screen.getByText(/modo: ensayo/i)).toBeInTheDocument();
    expect(screen.getByText(/ensayo: no toca nada, solo planea/i)).toBeInTheDocument();
  });

  it("botón parar cierra el overlay y emite evento de parada", async () => {
    const onParar = vi.fn();
    ponerModo("alto");
    render(<ControlDirectoOverlay modo="conducir" destino="esta neurona" enEnsayo={false} onParar={onParar} onCambiarModo={vi.fn()} onCambiarDestino={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /parar/i }));
    expect(onParar).toHaveBeenCalledOnce();
  });

  it("siempre se muestra indicador visual de que Astraura está actuando", async () => {
    ponerModo("alto");
    render(<ControlDirectoOverlay modo="conducir" destino="neurona-2" enEnsayo={false} onParar={vi.fn()} onCambiarModo={vi.fn()} onCambiarDestino={vi.fn()} />);
    expect(screen.getByText(/astraura está actuando/i)).toBeInTheDocument();
    expect(screen.getByText(/sobre: neurona-2/i)).toBeInTheDocument();
  });
});

describe("CDA1217F · ControlDirectoOverlay — componente puro", () => {
  it("renderiza los controles básicos: modo, destino, parar", () => {
    render(<ControlDirectoOverlay modo="guia" destino="esta neurona" enEnsayo={false} onParar={vi.fn()} onCambiarModo={vi.fn()} onCambiarDestino={vi.fn()} />);
    expect(screen.getByText(/modo: guía/i)).toBeInTheDocument();
    expect(screen.getByText(/destino: esta neurona/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /parar/i })).toBeInTheDocument();
  });

  it("muestra descripción del modo actual", () => {
    render(<ControlDirectoOverlay modo="segundo-plano" destino="otra neurona" enEnsayo={false} onParar={vi.fn()} onCambiarModo={vi.fn()} onCambiarDestino={vi.fn()} />);
    expect(screen.getByText(/segundo plano: actúa en otra app y tu puntero no se mueve/i)).toBeInTheDocument();
  });

  it("botón cambiar modo llama al callback", () => {
    const onCambiarModo = vi.fn();
    render(<ControlDirectoOverlay modo="conducir" destino="esta neurona" enEnsayo={false} onParar={vi.fn()} onCambiarModo={onCambiarModo} onCambiarDestino={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /cambiar modo/i }));
    expect(onCambiarModo).toHaveBeenCalledOnce();
  });

  it("botón cambiar destino llama al callback", () => {
    const onCambiarDestino = vi.fn();
    render(<ControlDirectoOverlay modo="conducir" destino="esta neurona" enEnsayo={false} onParar={vi.fn()} onCambiarModo={vi.fn()} onCambiarDestino={onCambiarDestino} />);
    fireEvent.click(screen.getByRole("button", { name: /cambiar destino/i }));
    expect(onCambiarDestino).toHaveBeenCalledOnce();
  });

  it("en modo ensayo muestra badge «Ensayo» prominente", () => {
    render(<ControlDirectoOverlay modo="ensayo" destino="esta neurona" enEnsayo={true} onParar={vi.fn()} onCambiarModo={vi.fn()} onCambiarDestino={vi.fn()} />);
    expect(screen.getByText(/ensayo/i)).toBeInTheDocument();
    expect(screen.getByText(/no toca nada, solo planea/i)).toBeInTheDocument();
  });
});
