import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
// En jsdom la biblioteca no reconoce los bytes de TextEncoder; aquí interesa QUÉ se dibuja.
const { dibujar } = vi.hoisted(() => ({ dibujar: vi.fn(async (_t: string) => "<svg></svg>") }));
vi.mock("qrcode", () => ({ default: { toString: dibujar } }));
import { VpnSistema } from "../vpn-sistema";
import type { ClienteSalida, SalidaVpn } from "@/lib/network/salida-vpn";
import { OPCIONES_SISTEMA, prepararParaSistema, red4, restarRedes, type SistemaVpn } from "@/lib/network/vpn-sistema";

const clave = (n: number) => Buffer.alloc(32, n).toString("base64");
const conf = (x: { ips?: string; punto?: string; dns?: string; dir?: string } = {}) =>
  `[Interface]\nPrivateKey = ${clave(1)}\nAddress = ${x.dir ?? "10.84.2.2/32"}\nDNS = ${x.dns ?? "1.1.1.1"}\nPostUp = rm -rf /\n\n[Peer]\nPublicKey = ${clave(2)}\nEndpoint = ${x.punto ?? "203.0.113.7:51820"}\nAllowedIPs = ${x.ips ?? "0.0.0.0/0"}\n`;
const valor = (t: string, k: string) => new RegExp(`^${k} = (.*)$`, "m").exec(t)?.[1];
const dentro = (redes: string, ip: string) => redes.split(", ").some((r) => {
  const [a, b] = [red4(r), red4(ip)!];
  return a !== null && b.base - (b.base % 2 ** (32 - a.bits)) === a.base;
});

describe("el archivo para la VPN del sistema", () => {
  it("restar redes no deja huecos ni se queda con lo quitado", () => {
    const quedan = restarRedes(["0.0.0.0/0"], ["10.0.0.0/8", "203.0.113.7"]).map((x) => red4(x)!);
    expect(quedan.reduce((n, r) => n + 2 ** (32 - r.bits), 0)).toBe(2 ** 32 - 2 ** 24 - 1);
  });

  it.each(["android", "iphone", "mac", "windows"] as SistemaVpn[])("en %s la malla cercana y el servidor van por fuera y lo demás por dentro", (s) => {
    const redes = valor(prepararParaSistema(conf(), s, OPCIONES_SISTEMA), "AllowedIPs")!;
    for (const ip of ["192.168.1.20", "10.3.4.5", "172.20.0.1", "169.254.1.1", "100.64.3.2", "224.0.0.251", "239.255.0.1", "255.255.255.255", "203.0.113.7"]) expect([ip, dentro(redes, ip)]).toEqual([ip, false]);
    for (const ip of ["8.8.8.8", "203.0.113.8", "172.32.0.1", "11.0.0.1", "223.255.255.1"]) expect([ip, dentro(redes, ip)]).toEqual([ip, true]);
    // `/0` haría que WireGuard en Windows bloquease la red local.
    expect(redes).not.toContain("0.0.0.0/0");
    expect(redes).toContain("2000::/3");
  });

  it("nada que se ejecute pasa, y solo Android nombra la app", () => {
    const [a, l] = [prepararParaSistema(conf(), "android", OPCIONES_SISTEMA), prepararParaSistema(conf(), "linux", OPCIONES_SISTEMA)];
    expect(a + l).not.toContain("PostUp");
    expect(valor(a, "ExcludedApplications")).toBe("app.starseed.os");
    expect(l).not.toContain("ExcludedApplications");
    expect(valor(l, "AllowedIPs")).toBe("0.0.0.0/0, ::/0");
  });

  it("un DNS que vive al otro lado del túnel sigue llegando", () => {
    const t = prepararParaSistema(conf({ dns: "10.64.0.1" }), "mac", OPCIONES_SISTEMA);
    expect(dentro(valor(t, "AllowedIPs")!, "10.64.0.1")).toBe(true);
  });

  it("un archivo que solo lleva a una red privada se respeta", () => {
    expect(valor(prepararParaSistema(conf({ ips: "10.9.0.0/24" }), "windows", OPCIONES_SISTEMA), "AllowedIPs")).toBe("10.9.0.0/24");
  });

  it("el bloqueo total de Windows es la ruta entera, y lo mal escrito se dice", () => {
    expect(valor(prepararParaSistema(conf(), "windows", { ...OPCIONES_SISTEMA, bloqueoTotal: true }), "AllowedIPs")).toBe("0.0.0.0/0, ::/0");
    expect(() => prepararParaSistema(conf(), "mac", { ...OPCIONES_SISTEMA, fuera: ["casa"] })).toThrow("casa");
    expect(() => prepararParaSistema(conf({ punto: "vpn.ejemplo.org:1" }), "linux", { ...OPCIONES_SISTEMA, fuera: ["9.9.9.9"] })).toThrow("número");
    expect(() => prepararParaSistema("hola", "mac", OPCIONES_SISTEMA)).toThrow("WireGuard");
  });
});

describe("la pantalla", () => {
  afterEach(cleanup);
  const montar = async (s: SalidaVpn | null) => {
    const orden = vi.fn(async (o: string) => (o === "pedir" ? { id: "x" } : { ip: "10.84.2.9", compartida: clave(3), servidor: clave(4), punto: "203.0.113.7:51820", nombre: "Nodo" }));
    const r = render(<VpnSistema cliente={{ ver: async () => s, orden } as unknown as ClienteSalida} />);
    const d = r.container.querySelector("details")!;
    await act(async () => { d.open = true; fireEvent(d, new Event("toggle")); });
    return { ...r, orden };
  };
  const tocar = (rol: string, name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole(rol, { name })); });

  it("con mi nodo, un toque: enseña el QR y la clave privada no viaja", async () => {
    const { orden } = await montar({ nodo: "Nodo", dueno: true, accesos: [] });
    await tocar("radio", "iPhone o iPad");
    await tocar("button", "Prepararla con Nodo");
    expect(orden.mock.calls.map((c) => c[0])).toEqual(["pedir", "activar"]);
    expect(orden.mock.calls[0][1 as never]).toEqual({ aparato: "iPhone o iPad · todo el aparato" });
    expect((await screen.findByRole("img", { name: /QR/ })).querySelector("svg")).toBeTruthy();
    const privada = valor(dibujar.mock.calls[0][0], "PrivateKey")!;
    expect(Buffer.from(privada, "base64").length).toBe(32);
    expect(JSON.stringify(orden.mock.calls)).not.toContain(privada);
  });

  it("una opción mal escrita no gasta un acceso del nodo", async () => {
    const { orden } = await montar({ nodo: "Nodo", dueno: true, accesos: [] });
    fireEvent.change(screen.getByPlaceholderText("203.0.113.0/24"), { target: { value: "casa" } });
    await tocar("button", "Prepararla con Nodo");
    expect([orden.mock.calls.length, screen.getByRole("alert").textContent]).toEqual([0, "Esto no es una dirección ni una red: casa"]);
  });

  it("sin nodo sirve el archivo de cualquier proveedor, y dice qué le pasa a la malla", async () => {
    await montar(null);
    await tocar("radio", "Windows");
    await tocar("checkbox", /Bloqueo total/);
    expect(screen.getByRole("note").textContent).toContain("se para");
    fireEvent.change(screen.getByLabelText("Archivo de WireGuard para todo el aparato"), { target: { value: conf() } });
    await tocar("button", "Preparar");
    expect(screen.getByRole("status").textContent).toContain("Lista para Windows");
  });
});
