/** INT1222-W — omitir un permiso que se da en Ajustes deja pedir el siguiente al momento, sin esperar al tope del anterior. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AsistentePermisos } from "../asistente-permisos";

let abiertos: string[] = [];
beforeEach(() => {
  window.localStorage.clear();
  abiertos = [];
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const concedidos = ["cercanos", "notificaciones", "microfono", "camara", "llamadas", "bateria", "accesibilidad", "todos-archivos", "instalar", "ubicacion", "datos-segundo-plano", "sin-pausa", "alarmas", "no-molestar", "escribir-ajustes"];
  const estados = { ...Object.fromEntries(concedidos.map((id) => [id, "concedido"])), "compartir-wifi": "desconocido", superposicion: "no-concedido" };
  (window as unknown as { __TAURI__: unknown }).__TAURI__ = {
    core: {
      invoke: async (c: string, a?: { id?: string }) => {
        if (c === "permisos_inicio_estado") return { plataforma: "android" };
        if (c === "permisos_sistema_estado") return { plataforma: "android", estados, paneles: ["compartir-wifi", "superposicion"] };
        if (c === "permisos_sistema_abrir") return void abiertos.push(a?.id ?? "");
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

it("Android: omitir un permiso de Ajustes mientras se espera deja pedir «Compartir tu Wi-Fi por Bluetooth» al momento", async () => {
  render(<AsistentePermisos />);
  await pulsar("Permitir todo");
  await waitFor(() => expect(abiertos).toEqual(["superposicion"]), { timeout: 5000 });
  await pulsar("Omitir este");
  await pulsar("Abrir Ajustes: Compartir tu Wi-Fi por Bluetooth");
  // Sin soltar el primero, este toque no hacía nada durante dos minutos.
  await waitFor(() => expect(abiertos).toEqual(["superposicion", "compartir-wifi"]), { timeout: 1000 });
  // Al acabarse la espera del primero, el segundo sigue pidiéndose.
  await act(async () => void (await new Promise((r) => setTimeout(r, 2500))));
  expect(abiertos).toHaveLength(2);
  expect(screen.getByText(/Actívalo en Ajustes y vuelve/)).toBeTruthy();
}, 20000);
