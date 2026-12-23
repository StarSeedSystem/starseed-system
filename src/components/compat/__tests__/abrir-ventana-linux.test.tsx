/** CMP1223A · La ventana se monta en su propia raíz: no puede depender de contextos de la app. */
import { act } from "react";
import { fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const motor = vi.hoisted(() => ({
  abrir: vi.fn(async () => ({ codigo: 0, cambiados: ["hola.sh", "nuevo.txt"] })),
  leer: vi.fn(async () => new Uint8Array([65])),
  teclear: vi.fn(),
  parar: vi.fn(async () => undefined),
}));
vi.mock("@/lib/compat/motor-linux", async (original) => ({
  ...(await original<typeof import("@/lib/compat/motor-linux")>()),
  arrancarLinux: vi.fn(async () => motor),
}));

import { abrirVentanaLinux } from "../abrir-ventana-linux";

it("se abre sin el árbol de la app, devuelve lo que cambió y se quita sola", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  // Un Blob propio: el de jsdom no trae `arrayBuffer`.
  const blob = { arrayBuffer: async () => new Uint8Array([1]).buffer } as Blob;
  let fin!: ReturnType<typeof abrirVentanaLinux>;
  await act(async () => { fin = abrirVentanaLinux({ nombre: "hola.sh", blob }); });
  fireEvent.click(await screen.findByRole("button", { name: "Continuar" }));
  const r = await fin;
  expect(r.ok).toBe(true);
  expect(r.cambiados?.map((c) => c.nombre)).toEqual(["hola.sh", "nuevo.txt"]);
  expect(r.cambiado?.nombre).toBe("hola.sh");
  expect(screen.queryByTestId("ventana-linux")).toBeNull();
});
