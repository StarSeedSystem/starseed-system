import { describe, expect, it, vi, beforeEach } from "vitest";
import { createRequire } from "node:module";
import { elegirPlan, esElCamino, esTelefono, leerPhy, leerSalida, quienContesta } from "../../../../../deploy/internet-gratuito/antenas.mjs";
import { encargoAstraura, porAvisar, sanearAjustesSugerencias, sanearAntenas, sugerirAntenas, type NodoConAntenas } from "../sugerencias-antenas";

const { recibeYEmite } = createRequire(import.meta.url)("../../../../../native/servidor-local/puerta.cjs") as { recibeYEmite: (t: string) => boolean };

const MODOS = "\tSupported interface modes:\n\t\t * managed\n\t\t * AP\n\t\t * monitor\n\tBand 1:\n\t\t\t* 2412.0 MHz [1] (20.0 dBm)\n\t\t\t* 2437.0 MHz [6] (20.0 dBm)\n\t\t\t* 2472.0 MHz [13] (20.0 dBm) (no IR)\n";
// Copiado de la Maggabox (BCM4331, b43) el 2026-12-22.
const MAGGABOX = `${MODOS}\tinterface combinations are not supported\n`;
const DOBLE = `${MODOS}\tvalid interface combinations:\n\t\t * #{ managed } <= 1, #{ AP, P2P-client, P2P-GO } <= 1, #{ P2P-device } <= 1,\n\t\t   total <= 3, #channels <= 2\n`;
const SOLO_UNA = `${MODOS}\tvalid interface combinations:\n\t\t * #{ managed, AP } <= 1,\n\t\t   total <= 1, #channels <= 1\n`;

describe("INT1222-I · qué puede cada antena", () => {
  it("lee si recibe y emite a la vez, igual en el nodo y en la app", () => {
    for (const [t, espera] of [[MAGGABOX, false], [DOBLE, true], [SOLO_UNA, false]] as const) {
      expect(leerPhy(t)).toMatchObject({ emite: true, aLaVez: espera, canales: [1, 6] });
      expect(recibeYEmite(t)).toBe(espera);
    }
  });
  it("la salida prestada por la malla no cuenta como propia", () => {
    expect(leerSalida("default via 10.0.0.1 dev bat0 metric 9000\ndefault via 192.168.0.1 dev wlan0 proto dhcp metric 600\ndefault via 192.168.0.1 dev eth0 metric 100")).toBe("eth0");
    expect(leerSalida("default via 10.0.0.1 dev bat0 metric 9000")).toBeNull();
  });
});

describe("INT1222-I · --auto elige la antena", () => {
  const a = (nombre: string, x = {}) => ({ nombre, usb: false, emite: true, aLaVez: false, canales: [1, 6, 11], canal: 11, ...x });
  const plan = (salida: string | null, cableConInternet: boolean, ...antenas: unknown[]) => elegirPlan({ salida, cableConInternet, antenas });
  it("la Maggabox espera por Wi-Fi y emite en cuanto el cable da internet", () => {
    expect(plan("wlp3s0b1", false, a("wlp3s0b1"))).toMatchObject({ modo: "esperar", antena: "wlp3s0b1" });
    expect(plan("enp2s0f0", false, a("wlp3s0b1"))).toMatchObject({ modo: "esperar" });
    expect(plan("enp2s0f0", true, a("wlp3s0b1"))).toMatchObject({ modo: "libre", antena: "wlp3s0b1", canal: 6 });
  });
  it("con una segunda antena no hace falta cable, y la USB va antes", () => {
    expect(plan("wlan0", false, a("wlan0"), a("wlan1"), a("wlan2", { usb: true }))).toMatchObject({ modo: "libre", antena: "wlan2" });
  });
  it("la misma antena emite en el canal del router, si puede", () => {
    expect(plan("wlan0", false, a("wlan0", { aLaVez: true }))).toMatchObject({ modo: "misma", antena: "wlan0", canal: 11 });
    expect(plan("wlan0", false, a("wlan0", { aLaVez: true, canal: 100 }))).toMatchObject({ modo: "esperar" });
  });
  it("sin internet propio no toca nada", () => {
    expect(plan(null, false, a("wlan0"))).toMatchObject({ modo: "esperar" });
    expect(plan(null, false, a("wlan0")).antena).toBeUndefined();
  });
});

describe("INT1222-S · un teléfono con cable", () => {
  const antena = { nombre: "wlp3s0b1", usb: false, emite: true, aLaVez: false, canales: [1, 6, 11], canal: null };
  const plan = (telefono: string | null) => elegirPlan({ salida: "enx1", cableConInternet: true, antenas: [antena], telefono });
  it("se emite solo si va por el Wi-Fi de casa; si no, se suelta", () => {
    expect(plan("casa")).toMatchObject({ modo: "libre", antena: "wlp3s0b1" });
    expect(plan("sin-permiso")).toMatchObject({ modo: "esperar" });
    expect(plan("fuera")).toMatchObject({ modo: "datos", antena: "enx1" });
  });
  it("se distingue de un adaptador de red", () => {
    expect(esTelefono("rndis_host", "00:11:22:33:44:55")).toBe(true);
    expect(esTelefono("ipheth", "")).toBe(true);
    expect(esTelefono("cdc_ncm", "a2:4e:10:00:00:01")).toBe(true);
    expect(esTelefono("cdc_ncm", "f8:e4:3b:00:00:01")).toBe(false);
    expect(esTelefono("r8152", "02:00:00:00:00:01")).toBe(false);
  });
  it("lee quién contesta en cada salto, y no toma por salto al destino", () => {
    expect(quienContesta("PING 1.1.1.1 (1.1.1.1) 56(84) bytes of data.\nFrom 192.168.0.1 icmp_seq=1 Time to live exceeded\n")).toEqual(["192.168.0.1"]);
    expect(quienContesta("64 bytes from 1.1.1.1: icmp_seq=1 ttl=57 time=9 ms")).toEqual([]);
  });
  it("reconoce una antena sin Wi-Fi 4", () => {
    expect(leerPhy(MODOS).n).toBe(false);
    expect(leerPhy(`${MODOS}\t\tCapabilities: 0x11ee\n\t\t\tHT20/HT40\n`).n).toBe(true);
  });
});

const caja: NodoConAntenas = { id: "caja", nombre: "Maggabox", so: "linux", esEste: true, antenas: [{ daInternet: true, emite: true, aLaVez: false }], cables: [{ conectado: false, daInternet: false }] };

describe("INT1222-T · un teléfono por Bluetooth", () => {
  const antena = { nombre: "wlp3s0b1", usb: false, emite: true, aLaVez: false, canales: [1, 6, 11], canal: 11 };
  const plan = (salida: string, x: { bluetooth?: string; telefono?: string }) => elegirPlan({ salida, cableConInternet: salida !== antena.nombre, antenas: [antena], ...x });
  it("la única antena deja el Wi-Fi para emitir solo cuando el teléfono está en casa", () => {
    expect(plan("wlp3s0b1", { bluetooth: "buscando" })).toMatchObject({ modo: "esperar" });
    expect(plan("wlp3s0b1", { bluetooth: "fuera" })).toMatchObject({ modo: "esperar" });
    expect(plan("wlp3s0b1", { bluetooth: "casa" })).toMatchObject({ modo: "libre", antena: "wlp3s0b1" });
  });
  it("al pasar a salir por el teléfono el plan es el mismo, y si se va de casa se corta", () => {
    const [antes, despues] = [plan("wlp3s0b1", { bluetooth: "casa" }), plan("bnep0", { telefono: "casa" })];
    expect([despues.modo, despues.antena]).toEqual([antes.modo, antes.antena]);
    expect((despues as { canal?: number }).canal).toBe((antes as { canal?: number }).canal);
    expect(plan("bnep0", { telefono: "fuera" })).toMatchObject({ modo: "datos", antena: "bnep0" });
  });
  it("si el teléfono no contesta, espera: ni empieza a compartir ni lo da por perdido (INT1222-U)", () => {
    expect(plan("wlp3s0b1", { bluetooth: "duda" })).toMatchObject({ modo: "esperar" });
    expect(plan("bnep0", { telefono: "duda" })).toMatchObject({ modo: "esperar" });
  });
  it("un salto que calla no es un salto distinto", () => {
    const casa: [number, string[]][] = [[1, ["192.168.0.1"]], [2, ["10.4.96.1"]]];
    const ve = (...x: [number, string[]][]) => esElCamino(casa, new Map(x));
    expect(ve([1, ["10.1.1.1"]], [2, ["192.168.0.1"]], [3, ["10.4.96.1"]])).toBe(true);
    expect(ve([1, ["192.168.0.1"]], [2, ["10.4.96.1"]], [3, []])).toBe(true);
    expect(ve([1, ["10.1.1.1"]], [2, ["192.168.0.1"]], [3, []])).toBeNull();
    expect(ve([1, []], [2, []], [3, []])).toBeNull();
    expect(ve([1, ["10.1.1.1"]], [2, ["100.64.0.1"]], [3, []])).toBe(false);
  });
});

describe("INT1222-I · sugerencias", () => {
  it("cada caso, la suya", () => {
    const de = (x: Partial<NodoConAntenas>) => sugerirAntenas([{ ...caja, ...x }])[0]?.id;
    expect(de({})).toBe("caja:cable");
    expect(de({ cables: [] })).toBe("caja:usb");
    expect(de({ antenas: [{ daInternet: true, emite: true, aLaVez: true }] })).toBe("caja:misma");
    expect(de({ antenas: [{ daInternet: false, emite: true, aLaVez: false }], cables: [{ conectado: true, daInternet: true }] })).toBe("caja:libre");
    expect(de({ so: "darwin" })).toBe("caja:mac-cable");
    expect(de({ so: "android" })).toBeUndefined();
  });
  it("avisa una vez, solo de este aparato, y otra vez si el problema vuelve", () => {
    const s = sugerirAntenas([caja, { ...caja, id: "otra", nombre: "Otra", esEste: false }]);
    const uno = porAvisar(sanearAjustesSugerencias(null), s, 1);
    expect(uno.avisos.map((x) => x.id)).toEqual(["caja:cable"]);
    expect(porAvisar(uno.ajustes, s, 2).avisos).toEqual([]);
    const resuelto = porAvisar(uno.ajustes, [], 3);
    expect(porAvisar(resuelto.ajustes, s, 4).avisos).toHaveLength(1);
    expect(porAvisar({ ...uno.ajustes, avisar: false, avisadas: {} }, s, 5).avisos).toEqual([]);
  });
  it("a la IA no le llegan identificadores, y lo raro se descarta", () => {
    expect(JSON.stringify(encargoAstraura([{ ...caja, id: "id-secreto" }], ""))).not.toContain("id-secreto");
    expect(sanearAntenas({ so: "linux", antenas: "x", cables: [] })).toBeNull();
    expect(sanearAntenas({ so: "linux", antenas: [{ emite: "sí", ssid: "MiCasa" }], cables: [] })).toEqual({ so: "linux", antenas: [{ daInternet: false, emite: null, aLaVez: null }], cables: [] });
  });
});

const avisar = vi.fn();
const enviar = vi.fn();
vi.mock("@/lib/notifications/app-notify", () => ({ notifyFromApp: (x: unknown) => avisar(x) }));
vi.mock("@/lib/messages/dm", () => ({ sendMessage: (...x: unknown[]) => enviar(...x) }));

describe("INT1222-I · avisos", () => {
  const datos = new Map<string, string>();
  beforeEach(() => {
    datos.clear(); avisar.mockReset(); enviar.mockReset();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => datos.get(k) ?? null, setItem: (k: string, v: string) => void datos.set(k, v) } });
  });
  it("solo escribe en los chats marcados, sin el nombre del nodo", async () => {
    const { guardarAjustesSugerencias, revisarAntenas } = await import("../avisos-antenas");
    await revisarAntenas(async () => [caja]);
    expect(avisar).toHaveBeenCalledTimes(1);
    expect(enviar).not.toHaveBeenCalled();
    guardarAjustesSugerencias({ avisar: true, chats: ["g1"], avisadas: {} });
    await revisarAntenas(async () => [caja]);
    await revisarAntenas(async () => [caja]);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar.mock.calls[0][0]).toBe("g1");
    expect(enviar.mock.calls[0][1].body).not.toContain("Maggabox");
  });
});
