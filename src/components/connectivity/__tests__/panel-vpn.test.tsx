import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PanelVpn } from "../panel-vpn";
import type { EstadoVpnPropia, PerfilVpn, RespuestaVpn, VpnPropia } from "@/lib/network/vpn-propia";

const perfil = (x: Partial<PerfilVpn>): PerfilVpn => ({ id: "a", nombre: "Oslo", origen: "archivo", activo: true, saltoPor: null, servidor: "oslo.ejemplo:51820", publica: "", direcciones: [], dns: [], todoInternet: true, permitidas: [], estado: "conectado", latenciaMs: 40, subidos: 2048, bajados: 5e6, ...x });
const ajustes: EstadoVpnPropia["ajustes"] = { modo: "manual", navegador: "todo", prestado: "directo", starseed: "directo", corte: true, sinInternet: "malla", eleccion: "orden", perfilFijo: null, rotarHoras: 6, reposoMin: 0, dns: [], reglas: [], auto: { redesNuevas: true, conocidas: [], limitada: "igual", horario: null, otraVpn: "apagar" } };
const estado = (x: Partial<EstadoVpnPropia> = {}): EstadoVpnPropia => ({ disponible: true, encendida: false, motivo: "Apagada a mano", pausaHasta: null, activo: null, averia: null, ajustes, perfiles: [], red: { huella: "a".repeat(16), limitada: null, otraVpn: null }, sucesos: [], recientes: [], proxy: null, nombreActivo: null, ...x });

function montar(e: EstadoVpnPropia | null | undefined, responde: (orden: string, d?: Record<string, unknown>) => Partial<RespuestaVpn> = () => ({})) {
  const orden = vi.fn(async (o: string, d?: Record<string, unknown>) => ({ ...(e as EstadoVpnPropia), ...responde(o, d) }));
  const vpn: VpnPropia = { estado: () => e, suscribir: () => () => undefined, orden };
  return { ...render(<PanelVpn vpn={vpn} />), orden };
}
const tocar = (x: Element) => act(async () => { fireEvent.click(x); });
const boton = (name: string | RegExp) => screen.getByRole("button", { name });

describe("panel de la VPN propia", () => {
  afterEach(cleanup);

  it("en la web lo dice y solo ofrece preparar la VPN del sistema", () => {
    const { container } = montar(null);
    expect(container.querySelector('[data-vpn-propia="no"]')?.textContent).toContain("app de StarSeed OS");
    expect(screen.queryByRole("switch")).toBeNull();
    expect([...container.querySelectorAll("button, input")].every((x) => x.closest("details"))).toBe(true);
  });

  it("sin servidores no se puede encender, y se añade uno pegando el archivo", async () => {
    const { orden } = montar(estado(), () => ({ ignorados: ["PostUp"] }));
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Archivo de WireGuard"), { target: { value: "[Interface]" } });
    await tocar(boton("Añadir"));
    expect(orden).toHaveBeenCalledWith("importar", { texto: "[Interface]", nombre: "" });
    expect(screen.getByText(/PostUp/)).toBeTruthy();
    expect((screen.getByLabelText("Archivo de WireGuard") as HTMLTextAreaElement).value).toBe(""); // la clave no se queda a la vista
  });

  it("(VPN0101A) la de dentro dice que es solo de StarSeed OS y la de todo el aparato va justo debajo, antes que los servidores", () => {
    montar(estado({ encendida: true, activo: "a", perfiles: [perfil({})] }));
    const dentro = screen.getByText("Solo dentro de StarSeed OS");
    const aparato = screen.getByText("VPN de todo el aparato");
    const servidores = screen.getByRole("list", { name: "Servidores" });
    expect(dentro.compareDocumentPosition(aparato) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(aparato.compareDocumentPosition(servidores) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("encender a mano estando en automático pasa a manual", async () => {
    const { orden } = montar(estado({ perfiles: [perfil({})], ajustes: { ...ajustes, modo: "auto" } }));
    await tocar(screen.getByRole("switch"));
    expect(orden.mock.calls).toEqual([["ajustes", { ajustes: { modo: "manual" } }], ["encender", undefined]]);
  });

  it("si cae, dice qué está cortado y qué sigue", () => {
    const { container } = montar(estado({ encendida: true, perfiles: [perfil({ estado: "sin-respuesta" })] }));
    expect(container.querySelector('[data-vpn-propia="caida"]')?.textContent).toContain("La malla y StarSeed siguen");
  });

  it("un sitio reciente se vuelve regla de un toque; uno mal escrito se avisa", async () => {
    const e = estado({ encendida: true, activo: "a", perfiles: [perfil({})], recientes: [{ en: 1, host: "ejemplo.org", via: "vpn", motivo: "general" }] });
    const { orden } = montar(e);
    await tocar(boton("ejemplo.org siempre directo"));
    expect(orden).toHaveBeenCalledWith("ajustes", { ajustes: { reglas: [{ patron: "ejemplo.org", via: "directo", perfil: null }] } });
    fireEvent.change(screen.getByLabelText("Sitio de la regla nueva"), { target: { value: "a b" } });
    await act(async () => { fireEvent.submit(screen.getByLabelText("Sitio de la regla nueva").closest("form")!); });
    expect(screen.getByRole("alert").textContent).toContain("no parece un sitio");
  });

  it("probar enseña con qué IP te ven; borrar pide confirmarlo", async () => {
    const { orden } = montar(estado({ perfiles: [perfil({})] }), () => ({ prueba: { ok: true, latenciaMs: 40, vpn: { ip: "203.0.113.5", pais: "NO" }, directa: { ip: "198.51.100.7", pais: "MX" }, distinta: true } }));
    await tocar(boton("Probar"));
    expect(screen.getByText(/203\.0\.113\.5 \(NO\).*198\.51\.100\.7 \(MX\)/)).toBeTruthy();
    await tocar(boton("Borrar"));
    expect(orden).not.toHaveBeenCalledWith("borrar", expect.anything());
    await tocar(boton("Sí, borrar"));
    expect(orden).toHaveBeenCalledWith("borrar", { id: "a" });
  });

  it("automático: confiar en la red de ahora", async () => {
    const { orden } = montar(estado({ perfiles: [perfil({})], ajustes: { ...ajustes, modo: "auto" } }));
    await tocar(boton("Confiar en esta red"));
    expect(orden).toHaveBeenCalledWith("ajustes", { ajustes: { auto: { conocidas: [{ huella: "a".repeat(16), nombre: "Casa" }] } } });
  });

  it("el guion del nodo se enseña una vez, con el aviso de no compartirlo", async () => {
    montar(estado(), () => ({ guion: "#!/bin/bash" }));
    fireEvent.change(screen.getByLabelText("Dirección del nodo"), { target: { value: "casa.ejemplo" } });
    await tocar(boton("Preparar el nodo"));
    expect((screen.getByLabelText("Guion para el nodo") as HTMLTextAreaElement).value).toBe("#!/bin/bash");
    expect(screen.getByText(/no lo compartas/)).toBeTruthy();
    await tocar(boton("Ya lo guardé"));
    expect(screen.queryByLabelText("Guion para el nodo")).toBeNull();
  });
});
