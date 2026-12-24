/** PIN1224A — tras «Permitir todo» los permisos se piden solos, uno detrás de otro, y la VPN lleva a su sitio. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AsistentePermisos } from "../asistente-permisos";
import { CLAVE_CADENA } from "@/lib/nativa/permisos-cadena";
import { CLAVE_PERMISOS_INICIO, leerGuardadoPermisos } from "@/lib/nativa/permisos-inicio";

/** Linux con dos permisos por dar que solo son permisos; el resto no aplica en este equipo. */
let pedidos: string[] = [];
let estados: Record<string, string> = {};
let foco = true;

beforeEach(() => {
  window.localStorage.clear();
  pedidos = [];
  foco = true;
  estados = { "preparar-linux": "no-concedido", arranque: "no-concedido" };
  vi.spyOn(document, "hasFocus").mockImplementation(() => foco);
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = {
    core: {
      invoke: async (c: string) => {
        if (c === "permisos_inicio_estado") return { plataforma: "linux" };
        if (c === "permisos_sistema_estado") return { plataforma: "linux", sesion: "x11", estados };
        if (c === "permisos_sistema_pedir" || c === "fondo_arranque") {
          pedidos.push(c);
          estados = { ...estados, [c === "fondo_arranque" ? "arranque" : "preparar-linux"]: "concedido" };
          return c === "fondo_arranque" ? { arranque_con_sistema: true } : true;
        }
        throw new Error("no");
      },
    },
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
});

const pulsar = async (nombre: string) => {
  const boton = await screen.findByRole("button", { name: nombre }, { timeout: 5000 });
  await act(async () => void fireEvent.click(boton));
};
const esperar = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

describe("AsistentePermisos: la cadena automática", () => {
  it("con un toque se piden todos en orden, se guarda lo contestado y se para en la VPN", async () => {
    render(<AsistentePermisos />);
    await pulsar("Permitir todo");
    expect(screen.getByRole("button", { name: "Pausar" })).toBeTruthy();
    await waitFor(() => expect(pedidos).toEqual(["permisos_sistema_pedir", "fondo_arranque"]), { timeout: 8000 });
    await screen.findByRole("button", { name: "Preparar la VPN" }, { timeout: 5000 });
    expect(leerGuardadoPermisos(window.localStorage.getItem(CLAVE_PERMISOS_INICIO)).vistos).toEqual(expect.arrayContaining(["preparar-linux", "arranque"]));
    await esperar(1500);
    expect(pedidos).toHaveLength(2);
  }, 20000);

  it("en pausa, o sin la ventana delante, no se pide nada", async () => {
    foco = false;
    render(<AsistentePermisos />);
    await pulsar("Permitir todo");
    await esperar(2600);
    expect(pedidos).toEqual([]);
    await pulsar("Pausar");
    foco = true;
    await esperar(2600);
    expect(pedidos).toEqual([]);
    await pulsar("Seguir solo");
    await waitFor(() => expect(pedidos.length).toBeGreaterThan(0), { timeout: 5000 });
  }, 20000);

  it("si la app se reabre a mitad, sigue sola sin repetir el toque; tras cerrarla, no", async () => {
    window.localStorage.setItem(CLAVE_CADENA, String(Date.now() - 60_000));
    render(<AsistentePermisos />);
    await waitFor(() => expect(pedidos).toEqual(["permisos_sistema_pedir", "fondo_arranque"]), { timeout: 9000 });
    cleanup();
    estados = { "preparar-linux": "no-concedido", arranque: "no-concedido" };
    pedidos = [];
    window.localStorage.clear();
    window.localStorage.setItem(CLAVE_CADENA, String(Date.now() - 11 * 60_000));
    render(<AsistentePermisos />);
    await screen.findByRole("button", { name: "Permitir todo" }, { timeout: 5000 });
    await esperar(2600);
    expect(pedidos).toEqual([]);
  }, 25000);
});
