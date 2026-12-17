/**
 * Pestaña «Antenas y señales»: el inventario vivo (`DetectedSignalsPanel`) y la ficha de cada señal
 * (`SignalDetailCard`). Se alimenta con señales construidas con los fixtures reales del Mapa y se
 * comprueba que cada filtro, cada vista y cada botón hace lo que dice, que los estados vacíos son honestos
 * (qué falta y qué botón real lo resuelve) y que datos raros (calidad nula, sin posición) no rompen nada.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { aparato, senal } from "@/lib/senales/__fixtures__/vivo";
import type { BleScanState, DetectedSignal } from "@/ai/astraura/mesh/signals";

const h = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), warning: vi.fn(), message: vi.fn() }),
  connect: vi.fn(),
  connectWifi: vi.fn(),
  transmit: vi.fn(),
  addServer: vi.fn(),
  prompt: vi.fn(),
  push: vi.fn(),
  startBle: vi.fn(),
  stopBle: vi.fn(),
  refresh: vi.fn(),
  solicitar: vi.fn(),
  hook: { current: null as unknown },
}));

vi.mock("sonner", () => ({ toast: h.toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: h.push }) }));
vi.mock("next/link", () => ({
  default: ({ href, children, ...r }: { href: string; children: React.ReactNode }) => <a href={href} {...r}>{children}</a>,
}));
vi.mock("next/dynamic", () => ({ default: () => () => <div data-testid="qr-sin-internet" /> }));
vi.mock("@/components/ui/confirm-dialog", () => ({ usePrompt: () => h.prompt }));
vi.mock("@/components/network/panel-vinculo", () => ({
  ListaVinculos: () => <div data-testid="lista-vinculos" />,
  PanelVinculo: ({ neurona }: { neurona: string }) => <div data-testid="panel-vinculo">{neurona}</div>,
}));
vi.mock("@/lib/malla/sincronizacion-neuronas-motor", () => ({
  solicitarSincronizacion: (...a: unknown[]) => h.solicitar(...a),
  useSolicitudesSync: () => [],
  senalesRedLocal: () => [],
  useRedLocal: () => ({}),
}));
vi.mock("../use-detected-signals", () => ({ useDetectedSignals: () => h.hook.current }));
vi.mock("@/ai/astraura/mesh", async (orig) => {
  const real = await orig<typeof import("@/ai/astraura/mesh")>();
  return {
    ...real,
    startMeshSubsystem: () => undefined,
    connectMesh: (...a: unknown[]) => h.connect(...a),
    connectWifiNode: (...a: unknown[]) => h.connectWifi(...a),
    transmit: (...a: unknown[]) => h.transmit(...a),
    addMeshServer: (...a: unknown[]) => h.addServer(...a),
  };
});
vi.mock("@/ai/astraura/mesh/signals", async (orig) => {
  const real = await orig<typeof import("@/ai/astraura/mesh/signals")>();
  return { ...real, startBleScan: (...a: unknown[]) => h.startBle(...a), stopBleScan: (...a: unknown[]) => h.stopBle(...a) };
});

import { resetMeshState, setMeshState } from "@/ai/astraura/mesh/store";
import { DetectedSignalsPanel } from "../detected-signals-panel";
import { SignalDetailCard } from "../signal-detail";

const BLE_OK: BleScanState = { support: "scan", adapter: true, scanning: false, detections: [], error: null, detail: "Bluetooth listo para escanear." };

function poner(signals: DetectedSignal[], extra: Record<string, unknown> = {}) {
  h.hook.current = { signals, ble: BLE_OK, loadingNeurons: false, unavailable: [], refresh: h.refresh, ...extra };
}

/** Un inventario realista: LoRa con GPS, un aparato propio, un faro público, la portadora IP, BLE y un puerto serie. */
function inventario(): DetectedSignal[] {
  return [
    senal("lora:177", { antenna: "lora", label: "Faro del Cerro", quality: 0.8, compatible: true,
      placement: { angleRad: 1, radiusFrac: 0.4, accuracyFrac: 0.05, mode: "gps", distanceM: 1500, accuracyM: 20, detail: "GPS" },
      actions: [{ id: "sync-now", label: "Sincronizar ahora", enabled: true }] }),
    aparato("n1", { label: "Mac de casa", quality: 0.9 }),
    senal("beacon:x", { antenna: "relay", label: "Neurona pública", quality: 0.4,
      starseed: { via: "relay-beacon", sourceId: "b1", name: "Pública", ownAccount: false, publico: true, offersPublic: true, capabilities: [], port: 8443 } as DetectedSignal["starseed"],
      actions: [{ id: "add-server", label: "Añadir como servidor", enabled: true }] }),
    senal("ip:ext", { antenna: "ip", label: "Portadora IP", quality: 0.7, compatible: false, signalType: "Wi-Fi" }),
    senal("ble:1", { antenna: "ble", label: "Auriculares", quality: null,
      placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector", distanceM: null, accuracyM: null, detail: "sin posición" } }),
    senal("serial:1", { antenna: "serial", label: "USB-0", quality: 0.5, simulated: true }),
  ];
}

beforeEach(() => {
  resetMeshState();
  for (const f of [h.connect, h.connectWifi, h.transmit, h.addServer, h.prompt, h.push, h.startBle, h.stopBle, h.refresh, h.solicitar, h.toast, h.toast.success, h.toast.error, h.toast.message]) f.mockReset();
  h.connect.mockResolvedValue(undefined);
  h.connectWifi.mockResolvedValue(undefined);
  h.startBle.mockResolvedValue({ ...BLE_OK, scanning: true });
  poner(inventario());
});
afterEach(() => { cleanup(); resetMeshState(); vi.unstubAllGlobals(); });

describe("Antenas y señales · inventario", () => {
  it("cabecera: total real y desglose (compatibles, con cuenta, con GPS)", () => {
    render(<DetectedSignalsPanel />);
    expect(screen.getByText(/Señales detectadas/)).toBeInTheDocument();
    // 6 señales; compatibles = todas menos la IP; con cuenta StarSeed = aparato + faro; con GPS = 1
    expect(screen.getByText(/5 compatibles · 2 con cuenta StarSeed · 1 con posición GPS real/)).toBeInTheDocument();
  });

  it("vista por categoría y capa: agrupa y la tarjeta se abre y se cierra", () => {
    render(<DetectedSignalsPanel />);
    const grupos = screen.getByTestId("senales-por-categoria");
    expect(within(grupos).getByText("Mis aparatos y neuronas")).toBeInTheDocument();
    const fila = within(grupos).getByText("Mac de casa").closest("button")!;
    expect(fila).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(fila);
    expect(fila).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByLabelText("Cerrar ficha de señal")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Cerrar ficha de señal"));
    expect(fila).toHaveAttribute("aria-expanded", "false");
  });

  it("filtro por familia de antena deja solo esa familia y «Todas» las devuelve", () => {
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /^Bluetooth.*\(1\)/ }));
    const grupos = screen.getByTestId("senales-por-categoria");
    expect(within(grupos).getByText("Auriculares")).toBeInTheDocument();
    expect(within(grupos).queryByText("Mac de casa")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /^Todas \(6\)/ }));
    expect(within(screen.getByTestId("senales-por-categoria")).getByText("Mac de casa")).toBeInTheDocument();
  });

  it("vista «Por antena»: muestra cada antena con su contador y los estados vacíos de las que no oyen", () => {
    poner([senal("lora:1", { antenna: "lora", label: "Solo uno" })]);
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    expect(screen.getByRole("button", { name: /Vista: Por antena/ })).toBeInTheDocument();
    expect(screen.queryByTestId("senales-por-categoria")).toBeNull();
    expect(screen.getByText("Solo uno")).toBeInTheDocument();
    // relé, cuenta, ip, ble y serial vacías → cada una dice por qué
    expect(screen.getByText(/Ninguna neurona StarSeed ha emitido un faro reciente/)).toBeInTheDocument();
    expect(screen.getByText(/El registro de la cuenta no devuelve otras neuronas/)).toBeInTheDocument();
    expect(screen.getByText(/Sin portadora IP activa/)).toBeInTheDocument();
  });

  it("vista «Por antena»: calidad nula se pinta «—», nunca un número inventado; simulador y no compatible se etiquetan", () => {
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    const ble = screen.getByText("Auriculares").closest("button")!;
    expect(within(ble).getByText("—", { selector: "span.w-8" })).toBeInTheDocument();
    expect(within(screen.getByText("USB-0").closest("button")!).getByText("simulador")).toBeInTheDocument();
    expect(within(screen.getByText("Portadora IP").closest("button")!).getByText("no compatible")).toBeInTheDocument();
  });

  it("sin ninguna señal: totales en 0, todas las antenas vacías con su acción y ningún error", () => {
    poner([]);
    render(<DetectedSignalsPanel />);
    expect(screen.getByText(/0 compatibles · 0 con cuenta StarSeed · 0 con posición GPS real/)).toBeInTheDocument();
    expect(screen.queryByTestId("senales-por-categoria")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    expect(screen.getByRole("button", { name: "Conectar radio USB" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conectar daemon meshtasticd" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Conectar nodo por IP" })).toBeInTheDocument();
  });

  it("aviso del simulador solo cuando la malla corre sobre él", () => {
    const { unmount } = render(<DetectedSignalsPanel />);
    expect(screen.queryByText(/Simulador activo/)).toBeNull();
    unmount();
    act(() => setMeshState({ status: "ready", transport: "simulator" }));
    render(<DetectedSignalsPanel />);
    expect(screen.getByText(/Simulador activo/)).toBeInTheDocument();
  });

  it("modo compacto no monta los vínculos ni la lista de fuentes no disponibles", () => {
    poner(inventario(), { unavailable: [{ id: "x", label: "Wi-Fi nativo", reason: "No lo expone el navegador", fix: "Instala la app" }] });
    const { rerender } = render(<DetectedSignalsPanel />);
    expect(screen.getByTestId("lista-vinculos")).toBeInTheDocument();
    expect(screen.getByText(/Qué NO se puede detectar aquí y por qué/)).toBeInTheDocument();
    expect(screen.getByText(/No lo expone el navegador/)).toBeInTheDocument();
    rerender(<DetectedSignalsPanel compact />);
    expect(screen.queryByTestId("lista-vinculos")).toBeNull();
    expect(screen.queryByText(/Qué NO se puede detectar aquí y por qué/)).toBeNull();
  });
});

describe("Antenas y señales · botones de la cabecera y de los estados vacíos", () => {
  it("«Sondear» llama a refresh", () => {
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Volver a sondear todas las fuentes" }));
    expect(h.refresh).toHaveBeenCalledTimes(1);
  });

  it("«Escanear BLE» inicia el escaneo y, con error, lo dice en un aviso", async () => {
    render(<DetectedSignalsPanel />);
    const btn = screen.getAllByRole("button", { name: /Escanear BLE/ })[0];
    fireEvent.click(btn);
    await waitFor(() => expect(h.startBle).toHaveBeenCalledTimes(1));
    h.startBle.mockResolvedValue({ ...BLE_OK, error: "Permiso denegado" });
    fireEvent.click(btn);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Permiso denegado"));
  });

  it("con escaneo en marcha el botón dice «Detener escaneo BLE» y lo detiene", async () => {
    poner(inventario(), { ble: { ...BLE_OK, scanning: true } });
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getAllByRole("button", { name: /Detener escaneo BLE/ })[0]);
    await waitFor(() => expect(h.stopBle).toHaveBeenCalledTimes(1));
    expect(h.startBle).not.toHaveBeenCalled();
  });

  it("sin soporte Bluetooth no se ofrece ningún botón de escaneo (no se promete lo que no se puede)", () => {
    poner(inventario(), { ble: { ...BLE_OK, support: "unsupported", detail: "Este navegador no tiene Web Bluetooth" } });
    render(<DetectedSignalsPanel />);
    expect(screen.queryByRole("button", { name: /Escanear BLE/ })).toBeNull();
  });

  it("estado vacío de LoRa: radio USB, BLE y daemon llaman a la conexión real; el daemon pide la URL", async () => {
    poner([]);
    h.prompt.mockResolvedValue("  http://nodo.local:4403 ");
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    fireEvent.click(screen.getByRole("button", { name: "Conectar radio USB" }));
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("serial"));
    fireEvent.click(screen.getByRole("button", { name: "Conectar radio BLE" }));
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("ble"));
    fireEvent.click(screen.getByRole("button", { name: "Conectar daemon meshtasticd" }));
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("daemon", { daemonUrl: "http://nodo.local:4403" }));
  });

  it("el daemon cancelado o vacío no conecta nada", async () => {
    poner([]);
    h.prompt.mockResolvedValue("   ");
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    fireEvent.click(screen.getByRole("button", { name: "Conectar daemon meshtasticd" }));
    await waitFor(() => expect(h.prompt).toHaveBeenCalled());
    expect(h.connect).not.toHaveBeenCalled();
  });

  it("estado vacío IP: pide el host y conecta por IP; un fallo se avisa y el botón vuelve a quedar usable", async () => {
    poner([]);
    h.prompt.mockResolvedValue("192.168.1.50");
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    h.connectWifi.mockRejectedValueOnce(new Error("Sin respuesta del nodo"));
    const btn = screen.getByRole("button", { name: "Conectar nodo por IP" });
    fireEvent.click(btn);
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Sin respuesta del nodo"));
    await waitFor(() => expect(btn).not.toBeDisabled());
    fireEvent.click(btn);
    await waitFor(() => expect(h.connectWifi).toHaveBeenLastCalledWith("192.168.1.50"));
  });

  it("estados vacíos de relé y cuenta: «Volver a sondear» y «Refrescar registro» refrescan", () => {
    poner([]);
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    fireEvent.click(screen.getByRole("button", { name: "Volver a sondear" }));
    fireEvent.click(screen.getByRole("button", { name: "Refrescar registro" }));
    expect(h.refresh).toHaveBeenCalledTimes(2);
  });

  it("el texto vacío de LoRa distingue «malla conectada sin vecinos» de «sin radio»", () => {
    poner([]);
    const { unmount } = render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    expect(screen.getByText(/No hay radio LoRa conectado/)).toBeInTheDocument();
    unmount();
    act(() => setMeshState({ status: "ready", transport: "serial" }));
    render(<DetectedSignalsPanel />);
    fireEvent.click(screen.getByRole("button", { name: /Vista: Por categoría y capa/ }));
    expect(screen.getByText(/ha oído a ningún vecino|aún no ha oído a ningún vecino/)).toBeInTheDocument();
  });
});

describe("Antenas y señales · ficha de la señal", () => {
  const acciones = (a: DetectedSignal["actions"]) => senal("x", { antenna: "ip", label: "Señal X", actions: a });

  it("muestra calidad, posición, compatibilidad y «Sin cuenta StarSeed vinculada» sin inventar nada", () => {
    render(<SignalDetailCard signal={senal("ble:9", { antenna: "ble", label: "Auriculares", quality: null, compatible: false, compatDetail: "No habla el protocolo",
      placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector", distanceM: null, accuracyM: null, detail: "sin posición" } })} />);
    expect(screen.getAllByText("no medible").length).toBeGreaterThan(0);
    expect(screen.getByText("no expresable en metros")).toBeInTheDocument();
    expect(screen.getByText(/Sin cuenta StarSeed vinculada/)).toBeInTheDocument();
    expect(screen.getByText(/No compatible con el protocolo de la malla/)).toBeInTheDocument();
  });

  it("señal de simulador se etiqueta «Simulador»", () => {
    render(<SignalDetailCard signal={senal("lora:5", { simulated: true })} />);
    expect(screen.getByText("Simulador")).toBeInTheDocument();
  });

  it("acción desactivada no ejecuta nada: avisa con su motivo exacto", async () => {
    render(<SignalDetailCard signal={acciones([{ id: "connect-serial", label: "Conectar USB", enabled: false, hint: "Web Serial no existe aquí" }])} />);
    fireEvent.click(screen.getByRole("button", { name: /Conectar USB/ }));
    await waitFor(() => expect(h.toast.message).toHaveBeenCalledWith("Conectar USB", { description: "Web Serial no existe aquí" }));
    expect(h.connect).not.toHaveBeenCalled();
    expect(screen.getByText("Web Serial no existe aquí", { selector: "li *, li" })).toBeInTheDocument();
  });

  it("acciones de conexión: serie, BLE y daemon llaman a connectMesh con su transporte", async () => {
    render(<SignalDetailCard signal={acciones([
      { id: "connect-serial", label: "Serie", enabled: true },
      { id: "connect-ble", label: "BLE", enabled: true },
      { id: "connect-daemon", label: "Daemon", enabled: true },
    ])} />);
    fireEvent.click(screen.getByRole("button", { name: "Serie" }));
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("serial"));
    fireEvent.click(screen.getByRole("button", { name: "BLE" }));
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("ble"));
    fireEvent.click(screen.getByRole("button", { name: "Daemon" }));
    await waitFor(() => expect(h.connect).toHaveBeenCalledWith("daemon", expect.objectContaining({ daemonUrl: expect.any(String) })));
  });

  it("«Abrir Red Mesh» llama a onOpenMesh y «Abrir neuronas» navega", async () => {
    const onOpenMesh = vi.fn();
    render(<SignalDetailCard onOpenMesh={onOpenMesh} signal={acciones([
      { id: "open-mesh", label: "Red Mesh", enabled: true },
      { id: "open-neurons", label: "Neuronas", enabled: true },
    ])} />);
    fireEvent.click(screen.getByRole("button", { name: "Red Mesh" }));
    await waitFor(() => expect(onOpenMesh).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Neuronas" }));
    await waitFor(() => expect(h.push).toHaveBeenCalledWith("/agent?tab=neuronas"));
  });

  it("conectar nodo Wi-Fi: sin host (cancelado) no conecta; con host conecta", async () => {
    render(<SignalDetailCard signal={acciones([{ id: "connect-wifi-node", label: "Nodo Wi-Fi", enabled: true }])} />);
    h.prompt.mockResolvedValueOnce(null);
    fireEvent.click(screen.getByRole("button", { name: "Nodo Wi-Fi" }));
    await waitFor(() => expect(h.prompt).toHaveBeenCalledTimes(1));
    expect(h.connectWifi).not.toHaveBeenCalled();
    h.prompt.mockResolvedValueOnce(" 10.0.0.7 ");
    fireEvent.click(screen.getByRole("button", { name: "Nodo Wi-Fi" }));
    await waitFor(() => expect(h.connectWifi).toHaveBeenCalledWith("10.0.0.7"));
  });

  it("añadir servidor: completa http:// y el puerto del faro; con URL completa la respeta", async () => {
    h.addServer.mockReturnValue({ name: "Pública" });
    const s = inventario()[2];
    render(<SignalDetailCard signal={s} />);
    h.prompt.mockResolvedValueOnce("mi-host.local");
    fireEvent.click(screen.getByRole("button", { name: /Añadir como servidor/ }));
    await waitFor(() => expect(h.addServer).toHaveBeenCalledWith(expect.objectContaining({ endpoint: "http://mi-host.local:8443", visibility: "public" })));
    h.prompt.mockResolvedValueOnce("https://x.example/api");
    fireEvent.click(screen.getByRole("button", { name: /Añadir como servidor/ }));
    await waitFor(() => expect(h.addServer).toHaveBeenLastCalledWith(expect.objectContaining({ endpoint: "https://x.example/api" })));
  });

  it("sincronizar un nodo LoRa va por la radio, direccionado a su nº de nodo, y avisa del resultado real", async () => {
    h.transmit.mockResolvedValue({ summary: "Enviado por LoRa", hops: [{ status: "sent" }] });
    render(<SignalDetailCard signal={inventario()[0]} />);
    fireEvent.click(screen.getByRole("button", { name: "Sincronizar ahora" }));
    await waitFor(() => expect(h.transmit).toHaveBeenCalledWith(expect.objectContaining({ target: "node", scope: "private", destNode: 177 })));
    await waitFor(() => expect(h.toast.success).toHaveBeenCalledWith("Sincronización enviada", { description: "Enviado por LoRa" }));
    h.transmit.mockResolvedValue({ summary: "Sin ruta", hops: [{ status: "failed" }] });
    fireEvent.click(screen.getByRole("button", { name: "Sincronizar ahora" }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("No se pudo sincronizar", { description: "Sin ruta" }));
  });

  it("sincronizar una neurona de la cuenta usa la solicitud firmada y ofrece el QR si no hay camino", async () => {
    h.solicitar.mockResolvedValue({ id: "s1", ok: false, detalle: "Sin ningún camino", ofrecerQr: true });
    const ap = aparato("n1", { actions: [{ id: "sync-now", label: "Sincronizar ahora", enabled: true }] });
    render(<SignalDetailCard signal={ap} />);
    expect(screen.getByTestId("panel-vinculo")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sincronizar ahora" }));
    await waitFor(() => expect(h.solicitar).toHaveBeenCalledTimes(1));
    expect(h.transmit).not.toHaveBeenCalled();
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("No se pudo enviar la solicitud", { description: "Sin ningún camino" }));
    expect(screen.getByText("Sin ningún camino")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Vincular sin internet/ }));
    expect(screen.getByTestId("qr-sin-internet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Ocultar el código/ }));
    expect(screen.queryByTestId("qr-sin-internet")).toBeNull();
  });

  it("un fallo al ejecutar la acción se avisa y la ficha sigue viva", async () => {
    h.connect.mockRejectedValueOnce(new Error("Puerto ocupado"));
    render(<SignalDetailCard signal={acciones([{ id: "connect-serial", label: "Serie", enabled: true }])} />);
    fireEvent.click(screen.getByRole("button", { name: "Serie" }));
    await waitFor(() => expect(h.toast.error).toHaveBeenCalledWith("Puerto ocupado"));
    expect(screen.getByRole("button", { name: "Serie" })).not.toBeDisabled();
  });

  it("la edad de «última vez oída» se calcula de la marca real y sin dato dice «sin dato»", () => {
    const { rerender } = render(<SignalDetailCard signal={senal("l:1", { lastHeard: Date.now() - 5 * 60_000, metrics: [{ label: "SNR", value: "6 dB" } as never] })} />);
    expect(screen.getByText("hace 5 min")).toBeInTheDocument();
    rerender(<SignalDetailCard signal={senal("l:1", { lastHeard: null, metrics: [{ label: "SNR", value: "6 dB" } as never] })} />);
    expect(screen.getByText("sin dato")).toBeInTheDocument();
  });
});
