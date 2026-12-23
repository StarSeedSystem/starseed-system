/**
 * FFL1222C · «Hablar y mirar» en la caja del orbe: encender, ver y apagar la conversación (FF-APP-25).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar). Vectores escritos desde el
 * encargo. Máquina de Live, herramientas y compuerta reales; oído, voz y planificador falsos. Sin red.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearRegistroBloqueos } from "@/lib/control-directo/bloqueo-agente";
import { ControladorControlUI, type DependenciasControlUI } from "@/lib/control-directo/control-ui";
import type { LiveExterno, OidoLive } from "@/lib/control-directo/live";
import { ajustesPorDefecto, aplicarParcheControl, type ParcheAjustesControl } from "@/lib/control-directo/perfil";
import { CompaneroControl } from "../companero-control";

const stt = vi.hoisted(() => ({ transcribirTramo: vi.fn(async () => "qué tengo pendiente"), loadModel: vi.fn(async () => true), isModelReady: vi.fn(() => true), isOssSttListening: vi.fn(() => false) }));
vi.mock("@/lib/aurora/stt-oss/oss-stt", () => stt);

const pasar = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const boton = () => screen.getByRole("button", { name: /Hablar y mirar|Parar la conversación/ });
const encendido = () => boton().getAttribute("aria-label") === "Parar la conversación";
/** Pulsa y espera a que acabe de abrirse (la primera vez carga el motor, que tarda). */
const pulsar = async () => { fireEvent.click(boton()); await waitFor(() => expect(c.getSnapshot().live?.estado).not.toBe("abriendo"), { timeout: 15_000 }); };
const estadoVisible = () => screen.getByTestId("estado-live").textContent;

let c: ControladorControlUI;
let t = 0;
beforeEach(() => { t = 0; window.localStorage.clear(); });
afterEach(() => { cleanup(); c.destruir(); vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(navigator, "mediaDevices"); document.body.innerHTML = ""; });

/** Un oído falso: `decir` entrega una frase; `soltar` cuenta que el micrófono se suelta. */
function oidoFalso() {
  let a: Parameters<OidoLive["abrir"]>[0] | null = null;
  const soltar = vi.fn();
  return {
    soltar,
    abrir: vi.fn(async (x: NonNullable<typeof a>) => { a = x; return { soltar }; }),
    audio: () => act(async () => { a!.audio(new Float32Array(480), 16_000); }),
    decir: async (texto: string) => { await act(async () => { a!.texto({ texto, confianza: 1, timestamp: Date.now(), esFinal: true }); }); await pasar(); },
  };
}

const montar = async (o: { live?: DependenciasControlUI["live"]; oido?: OidoLive | null; ajustes?: ParcheAjustesControl; confiar?: boolean } = {}) => {
  const oido = oidoFalso();
  let a = aplicarParcheControl(ajustesPorDefecto(), { primerUso: "elegido", modo: "fondo", ...o.ajustes });
  c = new ControladorControlUI({
    leerAjustes: () => a,
    guardarAjustes: (p) => (a = aplicarParcheControl(a, p)),
    objetivo: () => null,
    reloj: () => (t += 1),
    extra: { bloqueos: crearRegistroBloqueos(), decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 }) },
    live: {
      juicio: { decidir: async () => ({ respuestas: {}, cadena: [], ms: 0 }) },
      planificador: { turno: async function* () { yield "Vale\n"; } },
      voz: { hablar: async () => true, callar: () => {} },
      ...o.live,
    },
  });
  // Como en el layout: solo el anfitrión. El botón lo tiene que poner la propia caja.
  render(<CompaneroControl controlador={c} oidoLive={o.oido === null ? undefined : (o.oido ?? oido)} confiarSinteticos={o.confiar ?? true} />);
  act(() => c.abrir("orbe"));
  await screen.findByRole("button", { name: "Hablar y mirar" }, { timeout: 15_000 });
  return { oido };
};

describe("el micrófono solo con el gesto", () => {
  /** El oído de verdad con un micrófono de mentira. `sonar` manda bloques de ese nivel. */
  function microfono(pedir = vi.fn()) {
    const pista = { stop: vi.fn(), onended: null as (() => void) | null };
    pedir.mockResolvedValue({ getTracks: () => [pista] });
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia: pedir } });
    const nodo = { connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null as ((e: unknown) => void) | null };
    vi.stubGlobal("AudioContext", class { sampleRate = 48_000; state = "running"; destination = {}; createMediaStreamSource = () => ({ connect: vi.fn() }); createScriptProcessor = () => nodo; close = async () => {}; });
    const sonar = (nivel: number, veces: number) => act(async () => { for (let i = 0; i < veces; i++) nodo.onaudioprocess?.({ inputBuffer: { getChannelData: () => new Float32Array(2048).fill(nivel) } }); });
    return { pedir, pista, sonar };
  }

  it("no lo pide al montar ni con un clic que no es de la persona", async () => {
    const { pedir } = microfono();
    await montar({ oido: null, confiar: false });
    await pasar();
    fireEvent.click(boton());
    await pasar();
    expect(pedir).not.toHaveBeenCalled();
    expect(encendido()).toBe(false);
  });

  it("con el gesto lo abre, transcribe cada frase aquí y al parar lo suelta", async () => {
    const { pedir, pista, sonar } = microfono();
    await montar({ oido: null });
    await pulsar();
    expect(pedir).toHaveBeenCalledTimes(1);
    await sonar(0.2, 20);
    expect(stt.transcribirTramo).not.toHaveBeenCalled();
    await sonar(0, 30);
    await pasar();
    expect(stt.transcribirTramo).toHaveBeenCalledTimes(1);
    expect(screen.getByText("qué tengo pendiente")).toBeTruthy();
    await pulsar();
    expect(pista.stop).toHaveBeenCalled();
  });

  it("si el micrófono se desconecta, se apaga y lo dice", async () => {
    const { pista } = microfono();
    await montar({ oido: null });
    await pulsar();
    act(() => pista.onended!());
    expect(encendido()).toBe(false);
    expect(screen.getByText(/micrófono se ha desconectado/)).toBeTruthy();
  });

  it("al encenderlo corta el dictado del navegador: un solo micrófono", async () => {
    const parar = vi.fn();
    vi.stubGlobal("SpeechRecognition", class { start = vi.fn(); stop = parar; });
    await montar();
    fireEvent.click(screen.getByRole("button", { name: "Mantén para hablar" }));
    await pulsar();
    expect(parar).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Dejar de escuchar" })).toHaveProperty("disabled", true);
  });

  it("micrófono negado: lo explica y no queda encendido", async () => {
    await montar({ oido: { abrir: async () => { throw new DOMException("denied", "NotAllowedError"); } } });
    await pulsar();
    expect(screen.getByText(/No has dado permiso para usar el micrófono/)).toBeTruthy();
    expect(encendido()).toBe(false);
    expect(screen.queryByTestId("estado-live")).toBeNull();
  });
});

describe("lo que se ve es lo que hace", () => {
  it("escuchando, pensando y hablando, con la última frase entendida, anunciado con palabras", async () => {
    let escribir!: () => void;
    let callar!: () => void;
    const { oido } = await montar({ live: {
      planificador: { turno: async function* () { await new Promise<void>((r) => { escribir = r; }); yield "Tienes dos notas\n"; } },
      voz: { hablar: (_t, alSonar) => { alSonar(); return new Promise((r) => { callar = () => r(true); }); }, callar: () => {} },
    } });
    await pulsar();
    expect([estadoVisible(), c.getSnapshot().live?.estado]).toEqual(["Escuchando", "escuchando"]);
    expect(screen.getByTestId("estado-live").closest('[role="status"]')).not.toBeNull();
    await oido.decir("qué tengo pendiente");
    expect([estadoVisible(), c.getSnapshot().live?.estado]).toEqual(["Pensando", "pensando"]);
    expect(screen.getByText("qué tengo pendiente")).toBeTruthy();
    await act(async () => escribir());
    await pasar();
    expect([estadoVisible(), c.getSnapshot().live?.estado]).toEqual(["Hablando", "hablando"]);
    await act(async () => callar());
    await pasar();
    expect(estadoVisible()).toBe("Escuchando");
  });

  it("un paso delicado enseña la pastilla y «No» no lo hace", async () => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ x: 10, y: 10, left: 10, top: 10, width: 80, height: 30, right: 90, bottom: 40, toJSON: () => ({}) } as DOMRect);
    const publicar = document.body.appendChild(Object.assign(document.createElement("button"), { textContent: "Publicar" }));
    const clic = vi.fn();
    publicar.addEventListener("click", clic);
    const { oido } = await montar({ live: { planificador: { turno: async function* () { yield '{"tool":"act","args":{"lines":["click @\\"Publicar\\""]}}\n'; } } } });
    await pulsar();
    await oido.decir("pulsa Publicar");
    fireEvent.click(await screen.findByRole("button", { name: "No" }));
    await pasar();
    expect(screen.queryByRole("alertdialog", { name: "Confirmar acción" })).toBeNull();
    expect(clic).not.toHaveBeenCalled();
    expect(encendido()).toBe(true);
    // Contestada de viva voz, la pastilla también se va.
    await oido.decir("pulsa Publicar");
    await screen.findByRole("alertdialog", { name: "Confirmar acción" });
    await oido.decir("no");
    await waitFor(() => expect(screen.queryByRole("alertdialog", { name: "Confirmar acción" })).toBeNull());
    expect(clic).not.toHaveBeenCalled();
  });

  it("nombra a la empresa solo cuando ya recibe la voz", async () => {
    const externo: LiveExterno = { receptor: "empresa-x", nombre: "Empresa X", abrir: async () => ({ audio: () => {}, callar: () => {}, soltar: () => {} }) };
    const ajustes = { consentimiento: { receptores: ["empresa-x"], aceptadoEn: null }, voz: { soloLocal: false } };
    const { oido } = await montar({ ajustes, live: { externo } });
    await pulsar();
    expect(screen.getByText(/Tu voz no sale de este aparato/)).toBeTruthy();
    await oido.audio();
    expect(screen.queryByText(/Empresa X/)).toBeNull(); // aceptada, pero sin encender
    act(() => c.apagarLive());
    vi.spyOn(c as unknown as { ajustes: () => object }, "ajustes").mockReturnValue({ ...aplicarParcheControl(ajustesPorDefecto(), { primerUso: "elegido", ...ajustes }), live: { externo: "empresa-x" } });
    await pulsar();
    await oido.audio();
    expect(screen.getByText(/Tu voz va a Empresa X/)).toBeTruthy();
  });
});

describe("apagar", () => {
  it.each([
    ["«Parar»", () => { fireEvent.click(boton()); }],
    ["Escape dos veces", () => { fireEvent.keyDown(window, { key: "Escape" }); expect(encendido()).toBe(true); fireEvent.keyDown(window, { key: "Escape" }); }],
    ["cerrar la caja", () => { fireEvent.click(screen.getByRole("button", { name: "Cerrar el control directo" })); }],
    ["otra petición escrita", () => { void act(() => void c.pedir("abre documentos")); }],
  ])("%s suelta el micrófono", async (_n, apagar) => {
    const { oido } = await montar();
    await pulsar();
    expect(encendido()).toBe(true);
    apagar();
    await pasar();
    expect(oido.soltar).toHaveBeenCalledTimes(1);
    expect(c.getSnapshot().live?.estado).toBe("cerrado");
  });

  it("parar mientras se abre: el micrófono que llega tarde se suelta", async () => {
    let llegar!: () => void;
    const soltar = vi.fn();
    const abrir = vi.fn(() => new Promise<{ soltar(): void }>((r) => { llegar = () => r({ soltar }); }));
    await montar({ oido: { abrir } });
    fireEvent.click(boton());
    await vi.waitFor(() => expect(abrir).toHaveBeenCalled());
    expect(estadoVisible()).toBe("Abriendo el micrófono");
    fireEvent.click(boton());
    await act(async () => llegar());
    expect(soltar).toHaveBeenCalledTimes(1);
    expect(encendido()).toBe(false);
  });

  it("si solo se comparte una sección que no está delante, no se abre el micrófono", async () => {
    const { oido } = await montar({ ajustes: { privacidad: { compartir: "seccion", seccion: "documentos" } } as ParcheAjustesControl });
    await pulsar();
    expect(oido.abrir).not.toHaveBeenCalled();
    expect(c.getSnapshot().mensaje).toMatch(/no está en esta página/);
  });
});
