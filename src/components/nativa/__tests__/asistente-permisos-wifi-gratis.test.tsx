/** INT1222-V — en un nodo Linux, la lista de permisos enseña los términos antes de emitir el Wi-Fi gratis y los guarda. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AsistentePermisos } from "../asistente-permisos";
import { gratuitoActivo, leerGratuito } from "@/lib/malla/internet-gratuito/ajustes";

let emite = false;
let ordenes: string[] = [];
beforeEach(() => {
  window.localStorage.clear();
  emite = false;
  ordenes = [];
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = {
    core: {
      invoke: async (c: string, a?: { activo?: boolean }) => {
        ordenes.push(c);
        if (c === "permisos_inicio_estado") return { plataforma: "linux" };
        if (c === "permisos_sistema_estado") return { plataforma: "linux", sesion: "x11", estados: { "preparar-linux": "concedido", arranque: "concedido" } };
        if (c === "wifi_gratis_estado") return { activo: emite, antena: true, detalle: null };
        if (c === "wifi_gratis_fijar") return (emite = a?.activo === true);
        throw new Error("no");
      },
    },
  };
});
afterEach(() => {
  cleanup();
  delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
});

const pulsar = async (nombre: string | RegExp) => {
  const boton = await screen.findByRole("button", { name: nombre }, { timeout: 5000 });
  await act(async () => void fireEvent.click(boton));
};

describe("AsistentePermisos: emitir el Wi-Fi gratis (INT1222-V)", () => {
  it("«Ahora no» no toca el nodo ni acepta nada", async () => {
    render(<AsistentePermisos />);
    await pulsar("Permitir todo");
    await pulsar("Activar Emitir el Wi-Fi gratis");
    await pulsar("Ahora no");
    await waitFor(() => expect(screen.queryByTestId("terminos-gratuito")).toBeNull());
    expect(ordenes).not.toContain("wifi_gratis_fijar");
    expect(gratuitoActivo(leerGratuito())).toBe(false);
  }, 15000);

  it("aceptar los guarda como en Red Mesh y enciende el nodo", async () => {
    render(<AsistentePermisos />);
    await pulsar("Permitir todo");
    await pulsar("Activar Emitir el Wi-Fi gratis");
    await pulsar("Aceptar y seguir");
    await waitFor(() => expect(ordenes).toContain("wifi_gratis_fijar"), { timeout: 8000 });
    expect(gratuitoActivo(leerGratuito())).toBe(true);
    await waitFor(() => expect(screen.getByTestId("estado-emitir-wifi").textContent).toBe("Concedido"));
  }, 20000);
});
