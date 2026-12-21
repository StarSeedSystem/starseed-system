import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DetectedSignal } from "@/ai/astraura/mesh/signals";
import { AHORA, aparato, enlaceLocal, fila, medioPresencia, senal, SENALES_MEDIO } from "@/lib/senales/__fixtures__/vivo";

const h = vi.hoisted(() => ({
  escena: null as null | Record<string, any>,
  senales: [] as unknown[],
  filas: [] as unknown[],
  presencia: { conectado: true, medios: [] as unknown[] },
  locales: [] as unknown[],
  mesh: {} as Record<string, unknown>,
  webgl: true,
  reducido: false,
  ble: { support: "scan", adapter: true, scanning: false, detections: [], detail: "ok" } as Record<string, unknown>,
  refresh: vi.fn(),
}));

vi.mock("next/dynamic", () => ({
  default: () => function EscenaDoble(props: Record<string, any>) {
    h.escena = props;
    return (
      <div data-testid="escena" aria-label={props.descripcion}>
        {props.marcadores.map((m: { id: string; y: number }) => (
          <button key={m.id} data-testid={`marcador-${m.id}`} data-y={m.y.toFixed(2)} onClick={() => props.onSeleccionar(m.id)} />
        ))}
        {props.medios.map((m: { id: string }) => (
          <button key={m.id} data-testid={`medio-${m.id}`} onClick={() => props.onSeleccionar(m.id)} />
        ))}
        <button data-testid="clic-yo" onClick={() => props.onSeleccionar("yo")} />
        <button data-testid="perder-contexto" onClick={() => props.onPerdido?.()} />
        <button data-testid="clic-vacio" onClick={() => props.onSeleccionar(null)} />
      </div>
    );
  },
}));
vi.mock("framer-motion", () => ({ useReducedMotion: () => h.reducido }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), message: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/senales/webgl", () => ({ webglDisponible: () => h.webgl, olvidarWebgl: () => undefined }));
vi.mock("@/ai/astraura/mesh", () => ({
  useMeshState: () => h.mesh,
  detectSignals: async () => [
    { kind: "mesh", label: "Malla P2P (LoRa)", status: "active", detail: "", controllable: true, actions: [] },
    { kind: "nfc", label: "NFC", status: "unsupported", detail: "", controllable: false, actions: [] },
  ],
  subscribeConnectivity: () => () => undefined,
}));
vi.mock("@/ai/astraura/mesh/signals", async (orig) => ({
  ...(await orig<typeof import("@/ai/astraura/mesh/signals")>()),
  startBleScan: vi.fn(async () => ({ scanning: true, detections: [], detail: "" })),
  stopBleScan: vi.fn(),
}));
vi.mock("../../use-detected-signals", () => ({
  useDetectedSignals: () => ({ signals: h.senales, ble: h.ble, loadingNeurons: false, unavailable: [], refresh: h.refresh }),
  ordenarSenalesPorCalidad: (s: DetectedSignal[]) =>
    [...s].sort((a, b) => (b.quality ?? -1) - (a.quality ?? -1) || a.id.localeCompare(b.id)),
}));
vi.mock("@/lib/network/malla-neuronas", () => ({
  useMallaNeuronasEstado: () => ({ misDispositivos: h.filas, cercanas: [], loading: false }),
}));
vi.mock("@/lib/neurons/presencia", () => ({ usePresenciaNeuronas: () => h.presencia }));
vi.mock("@/lib/malla/registro-enlaces-locales", () => ({ useEnlacesLocales: () => h.locales }));
vi.mock("@/lib/neurons/medio", () => ({
  describirMedio: () => ({ id: "m-yo", tipo: "navegador", etiqueta: "Chrome · localhost" }),
}));
vi.mock("@/lib/neurons/senales-medio", async () => {
  const f = await import("@/lib/senales/__fixtures__/vivo");
  return { medirSenales: async () => f.SENALES_MEDIO };
});
vi.mock("@/lib/consumo/usuario", () => ({ uidActual: async () => "uid-yo" }));
vi.mock("../../signal-detail", () => ({
  SignalDetailCard: ({ signal, ficha, onClose }: { signal: DetectedSignal; ficha?: { secciones: { datos: { etiqueta: string; valor: string; estado: string }[] }[] }; onClose: () => void }) => (
    <div data-testid="ficha">
      <span>{`Ficha de ${signal.label}`}</span>
      {ficha?.secciones.flatMap((s) => s.datos).map((d) => (
        <span key={d.etiqueta} data-testid="dato">{`${d.etiqueta}: ${d.valor} [${d.estado}]`}</span>
      ))}
      <button onClick={onClose}>cerrar ficha</button>
    </div>
  ),
}));

import { MapaSenales } from "../mapa-senales";
import { CLAVE_PREFERENCIAS_MAPA } from "@/lib/senales/preferencias-mapa";

const DUENA = { via: "neuron-registry" as const, sourceId: "n1", name: "Mac", ownAccount: true, capabilities: [] };
const RUTA = { clase: "misma-red-local" as const, tipoLocal: "host", tipoRemoto: "host", protocolo: "udp", rttMs: 12, bytesEnviados: 1, bytesRecibidos: 2, medidoEn: AHORA };

function base(): DetectedSignal[] {
  return [
    senal("lora:7", { label: "Nodo Norte", quality: 0.9 }),
    senal("lora:9", {
      label: "Nodo Sur", quality: 0.6,
      placement: { angleRad: 1.2, radiusFrac: 0.6, accuracyFrac: 0.03, mode: "gps", distanceM: 900, accuracyM: 35, detail: "p" },
    }),
    senal("ble:1", {
      antenna: "ble", label: "Auriculares", quality: null, color: "#60a5fa",
      placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector", distanceM: null, accuracyM: null, detail: "p" },
    }),
    aparato("n1", {
      label: "Mi Mac", quality: 1, color: "#c084fc", starseed: { ...DUENA, name: "Mi Mac" },
    }),
  ];
}

beforeEach(() => {
  h.escena = null;
  h.webgl = true;
  h.reducido = false;
  h.refresh.mockClear();
  h.mesh = {
    status: "ready", transport: "serial", region: "EU_868", edges: [], remoteTopologies: [],
    self: { num: 1, isSelf: true, lat: 40, lon: -3, presence: "online", lastHeard: AHORA },
    nodes: [
      { num: 1, isSelf: true, presence: "online", lastHeard: AHORA },
      { num: 7, presence: "online", lastHeard: AHORA },
      { num: 8, presence: "offline", lastHeard: AHORA },
    ],
  };
  h.senales = base();
  h.filas = [
    fila("yo", { esEsteDispositivo: true, syncDeviceId: "sync-yo" }),
    fila("n1", { enlace: { estado: "conectado", latenciaMs: 12, ruta: RUTA } }),
  ];
  h.presencia = { conectado: true, medios: [medioPresencia("n1", "m-n1a"), medioPresencia("n1", "m-n1b", { visible: false, etiqueta: "App nativa" })] };
  h.locales = [];
  window.localStorage.clear();
  // (SEN1220R) Lo primero es ya el radar 2D; estas pruebas son del lienzo 3D, que se elige a mano.
  window.localStorage.setItem("starseed.mapa-senales.v1", JSON.stringify({ vista: "3d", vistaElegida: true }));
});
afterEach(() => cleanup());

describe("Mapa 3D de señales reales · sin aviso de fallo R3F (SEN1217M)", () => {
  it("no muestra el mensaje de fallo R3F cuando WebGL está disponible", () => {
    render(<MapaSenales compacto={false} />);
    expect(screen.queryByText(/El mapa 3D dejó de pintar/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Hooks can only be used within the Canvas/)).not.toBeInTheDocument();
  });

  it("registra el fallo en consola y no muestra mensaje de fallo R3F al recuperar el contexto", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(<MapaSenales compacto={false} />);
    await act(async () => { await Promise.resolve(); });
    // Simular pérdida de contexto
    const botonPerder = screen.getByTestId("perder-contexto");
    fireEvent.click(botonPerder);
    // El mensaje ya no se muestra al usuario (se registra en consola)
    expect(screen.queryByText(/perdió el contexto WebGL/)).not.toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalledWith("[MapaSenales] Fallo en el lienzo 3D:", "el navegador perdió el contexto WebGL");
    // Volver a 3D
    const vista3d = screen.getByRole("button", { name: /Mapa 3D/ });
    fireEvent.click(vista3d);
    expect(screen.queryByText(/El mapa 3D dejó de pintar/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Hooks can only be used within the Canvas/)).not.toBeInTheDocument();
    warnSpy.mockRestore();
  });
});
