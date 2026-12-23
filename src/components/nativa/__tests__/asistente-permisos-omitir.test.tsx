/** INT1222-W — omitir un permiso que se da en Ajustes deja pedir el siguiente al momento, sin esperar al tope del anterior. */
import { afterEach, beforeEach, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AsistentePermisos } from "../asistente-permisos";

let abiertos: string[] = [];
beforeEach(() => {
  window.localStorage.clear();
  abiertos = [];
  const concedidos = ["cercanos", "notificaciones", "microfono", "camara", "llamadas", "bateria", "accesibilidad", "todos-archivos", "instalar"];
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
  delete (window as unknown as { __TAURI__?: unknown }).__TAURI__;
});

const pulsar = async (nombre: string | RegExp) => {
  const boton = await screen.findByRole("button", { name: nombre }, { timeout: 5000 });
  await act(async () => void fireEvent.click(boton));
};

it("Android: omitir «Compartir tu Wi-Fi por Bluetooth» mientras se espera no bloquea lo siguiente", async () => {
  render(<AsistentePermisos />);
  await pulsar(/Empezar/);
  await pulsar("Abrir Ajustes: Compartir tu Wi-Fi por Bluetooth");
  await waitFor(() => expect(abiertos).toEqual(["compartir-wifi"]));
  await pulsar("Omitir este");
  await pulsar("Abrir Ajustes: Mostrar sobre otras apps");
  await waitFor(() => expect(abiertos).toEqual(["compartir-wifi", "superposicion"]), { timeout: 1000 });
  // Al acabarse la espera del primero, el segundo sigue en pantalla.
  await act(async () => void (await new Promise((r) => setTimeout(r, 2500))));
  expect(screen.getByTestId("boton-pedir-actual").textContent).toBe("Abrir Ajustes: Mostrar sobre otras apps");
}, 20000);
