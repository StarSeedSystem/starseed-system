import { createPrivateKey } from "node:crypto";
import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { VpnInvitaciones } from "../vpn-invitaciones";
import { publicaDe, type ClienteSalida, type SalidaVpn } from "@/lib/network/salida-vpn";

const { leerConf } = createRequire(import.meta.url)("../../../../native/servidor-local/vpn.cjs");
const clave = (n: number) => Buffer.alloc(32, n).toString("base64");

async function montar(s: SalidaVpn | null, respuestas: Record<string, unknown> = {}) {
  const orden = vi.fn(async (o: string) => respuestas[o] ?? {});
  const importar = vi.fn(async (_texto: string, _nombre: string) => ({}));
  const cliente = { ver: async () => s, orden } as unknown as ClienteSalida;
  let r!: ReturnType<typeof render>;
  await act(async () => { r = render(<VpnInvitaciones mias={[]} importar={importar} cliente={cliente} />); });
  return { ...r, orden, importar };
}
const tocar = (name: string | RegExp) => act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
const activado = { ip: "10.84.1.2", compartida: clave(3), servidor: clave(4), punto: "nodo.ejemplo:51820", nombre: "Nodo" };

describe("invitaciones de la VPN del nodo", () => {
  afterEach(cleanup);

  it("la clave pública es la misma que calcula Node", () => {
    for (let i = 0; i < 5; i++) {
      const k = crypto.getRandomValues(new Uint8Array(32));
      const der = Buffer.concat([Buffer.from("302e020100300506032b656e04220420", "hex"), k]);
      const x = createPrivateKey({ key: der, format: "der", type: "pkcs8" }).export({ format: "jwk" }).x!;
      expect(Buffer.from(publicaDe(k)).toString("base64url")).toBe(x);
    }
  });

  it("sin nodo que lo ofrezca no enseña nada", async () => {
    expect((await montar(null)).container.innerHTML).toBe("");
  });

  it("un aparato propio se añade de un toque, el motor entiende el archivo y la privada no viaja al nodo", async () => {
    const { orden, importar } = await montar({ nodo: "Nodo", dueno: true, accesos: [], personas: [], invitaciones: [] }, { pedir: { id: "x" }, activar: activado });
    await tocar("Añadir a este aparato");
    const [texto, nombre] = importar.mock.calls[0];
    const conf = leerConf(texto).perfiles[0];
    expect([nombre, conf.publica, conf.punto.puerto]).toEqual(["Nodo", clave(4), 51820]);
    expect(JSON.stringify(orden.mock.calls)).not.toContain(conf.privada);
    expect(screen.getByRole("status").textContent).toContain("Está apagado");
  });

  it("quien lleva el nodo aprueba con un toque y quita con dos", async () => {
    const { orden } = await montar({ nodo: "Nodo", dueno: true, accesos: [], invitaciones: [], personas: [{ id: "p", nombre: "Luz", correo: "luz@ejemplo.org", aparato: "Android", estado: "pendiente", hasta: null, ip: null, uso: null }] });
    await tocar("Aprobar a Luz");
    expect(orden).toHaveBeenLastCalledWith("aprobar", { id: "p" });
    await tocar("Rechazar a Luz");
    expect(orden).toHaveBeenCalledTimes(1);
    await tocar("Sí, quitar a Luz");
    expect(orden).toHaveBeenLastCalledWith("quitar", { id: "p" });
  });

  it("quien no lo lleva solo puede pedir con código, sabiendo qué se verá", async () => {
    const { orden, container } = await montar({ nodo: "Nodo", dueno: false, accesos: [] });
    expect(container.textContent).toContain("verá tu correo");
    expect(screen.queryByText("Personas invitadas")).toBeNull();
    fireEvent.change(screen.getByLabelText("Código de invitación"), { target: { value: " abc " } });
    await tocar("Pedir acceso");
    expect(orden.mock.calls[0]).toEqual(["pedir", expect.objectContaining({ codigo: "abc" })]);
  });
});
