/**
 * FOR1221A · FFS1221-13 · el orbe de Astraura
 * Pulsar el orbe abre el control directo y el primer uso es un ensayo (el compañero enseña
 * las líneas); mantenerlo abre el menú de Astraura. Los dos gestos son configurables.
 * Se monta el AuroraWidget de verdad; lo pesado (voz, 3D, bots) se sustituye por nada.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/hub", useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/context/perimeter-context", () => ({ usePerimeter: () => ({ activeEdge: "anchor", setActiveEdge: vi.fn() }) }));
vi.mock("../../aurora-provider", () => ({
  useAurora: () => ({
    capabilities: { hasSpeechRecognition: false },
    voiceUnavailable: false,
    speaking: false,
    listening: false,
    engaged: false,
    supported: false,
    transcript: "",
    lastReply: "",
    start: vi.fn(),
    engage: vi.fn(),
    disengage: vi.fn(),
    interrupt: vi.fn(),
    retryVoice: vi.fn(),
    requestAccess: vi.fn(async () => undefined),
    enabled: true,
    paused: false,
    interim: "",
    actionStatus: null,
    conversation: [],
    pauseSpeech: vi.fn(),
    resumeSpeech: vi.fn(),
    skipForward: vi.fn(),
    skipBack: vi.fn(),
  }),
}));
vi.mock("../../aurora-orb", () => ({ AuroraOrb: () => null }));
vi.mock("../../quantum-orb-live-talk", () => ({ QuantumOrbLiveTalk: () => null }));
vi.mock("../../aurora-mini-player", () => ({ AuroraMiniPlayer: () => null }));
vi.mock("@/lib/astraura-bots/adaptadores/expresion-orbe", () => ({ useBotPredeterminado: () => null, useExpresionBot: () => undefined }));

import { AuroraWidget } from "../../aurora-widget";
import { CompaneroControl } from "../companero-control";
import { ControladorControlUI, __fijarControlDirectoUI } from "@/lib/control-directo/control-ui";
import { crearRegistroBloqueos } from "@/lib/control-directo/bloqueo-agente";
import { crearPlanificadorFalso } from "@/lib/control-directo/sesion";
import { guardarAjustesControl, leerAjustesControl } from "@/lib/control-directo/perfil";

const orbe = () => screen.getByRole("button", { name: "Aurora" });
const puntero = { pointerId: 3, pointerType: "mouse", isPrimary: true, button: 0, clientX: 100, clientY: 100 };
const esperar = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

let controlador: ControladorControlUI;

beforeEach(() => {
  cleanup();
  localStorage.clear();
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: vi.fn().mockImplementation((q: string) => ({
      matches: false, media: q, onchange: null,
      addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn(), dispatchEvent: vi.fn(),
    })),
  });
  controlador = new ControladorControlUI({
    objetivo: (l) => (l.startsWith("click") ? { x: 40, y: 40, width: 24, height: 24 } : null),
    extra: {
      planificador: crearPlanificadorFalso([["click 40 40", "type \"hola\"", "done"]]),
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 }),
      bloqueos: crearRegistroBloqueos(),
      cuadro: { ancho: 800, alto: 600 },
    },
  });
  __fijarControlDirectoUI(controlador);
});
afterEach(() => {
  __fijarControlDirectoUI(null);
  cleanup();
});

describe("orbe · pulsar", () => {
  it("pulsar abre el control directo y el primer uso ensaya: el compañero enseña las líneas", async () => {
    render(<><AuroraWidget /><CompaneroControl confiarSinteticos /></>);
    fireEvent.pointerDown(orbe(), puntero);
    fireEvent.pointerUp(orbe(), puntero);
    expect(controlador.getSnapshot().abierta).toBe(true);
    expect(controlador.getSnapshot().origen).toBe("orbe");

    const caja = await screen.findByRole("dialog", { name: "Control directo de Astraura" });
    expect(within(caja).getByText(/Primer uso:/)).toBeTruthy();
    fireEvent.change(within(caja).getByLabelText("Pide a Astraura que haga algo"), { target: { value: "escribe un saludo" } });
    fireEvent.click(within(caja).getByRole("button", { name: "Pedir" }));

    const plan = await screen.findByRole("list", { name: "Plan" });
    await waitFor(() => expect(within(plan).getAllByRole("listitem").length).toBeGreaterThanOrEqual(2));
    const filas = within(plan).getAllByRole("listitem").map((li) => li.textContent ?? "");
    expect(filas[0]).toContain("click 40 40");
    expect(filas[0]).toContain("haría");
    expect(filas[1]).toContain("type");
    expect(controlador.getSnapshot().modo).toBe("ensayo");
    // Tras el ensayo se elige modo, y queda en los ajustes.
    expect(await screen.findByRole("group", { name: "Elige cómo actúa Astraura" })).toBeTruthy();
    expect(leerAjustesControl().primerUso).toBe("ensayado");
  });

  it("con «pulsar = hablar» el toque no abre el control directo", async () => {
    guardarAjustesControl({ orbe: { pulsar: "voz" } });
    render(<AuroraWidget />);
    await esperar(0);
    fireEvent.pointerDown(orbe(), puntero);
    fireEvent.pointerUp(orbe(), puntero);
    expect(controlador.getSnapshot().abierta).toBe(false);
  });
});

describe("orbe · mantener", () => {
  it("mantener abre el menú de Astraura (con Control directo, Hablar y Menú StarSeed), no el control directo", async () => {
    render(<AuroraWidget />);
    fireEvent.pointerDown(orbe(), puntero);
    await esperar(560);
    fireEvent.pointerUp(orbe(), puntero);
    expect(await screen.findByRole("button", { name: /Menú StarSeed/ })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Hablar/ })).toBeTruthy();
    expect(controlador.getSnapshot().abierta).toBe(false);
    // Desde el menú, «Control directo» abre la misma sesión.
    fireEvent.click(screen.getByRole("button", { name: /^Control directo/ }));
    expect(controlador.getSnapshot().abierta).toBe(true);
  });

  it("con «mantener = control directo» mantener abre la sesión", async () => {
    guardarAjustesControl({ orbe: { mantener: "control-directo" } });
    render(<AuroraWidget />);
    await esperar(0);
    fireEvent.pointerDown(orbe(), puntero);
    await esperar(560);
    fireEvent.pointerUp(orbe(), puntero);
    expect(controlador.getSnapshot().abierta).toBe(true);
  });
});
