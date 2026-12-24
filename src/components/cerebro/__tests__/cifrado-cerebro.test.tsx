import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import { AppearanceProvider } from "@/context/appearance-context";
import { clienteFalso, reiniciarBase, tablas } from "@/lib/cifrado/__tests__/base-falsa";
vi.mock("@/utils/supabase/client", () => ({ createClient: () => clienteFalso }));
import { abrirConflictos, exportBrainMemory, protegerCopiasLocales, readMirror, readOfflineQueue, writeMemoryContentResilient } from "@/lib/brains/memory-offline";
import { listMemoryFiles } from "@/lib/cerebro/memory-files";
import { _reiniciarCifradoCerebros } from "@/lib/cifrado/cerebros";
import { _reiniciarLlavero } from "@/lib/cifrado/llavero";
import { esCifrado } from "@/lib/cifrado/nucleo.mjs";
import { AvisoCifrado, CifradoCerebroPanel } from "../cifrado-cerebro";
expect.extend(matchers);

const FRASE = "una frase larga de prueba";
const montar = (el: ReactElement) => render(<AppearanceProvider>{el}</AppearanceProvider>);
const escribir = (etiqueta: RegExp, valor: string) => fireEvent.change(screen.getByLabelText(etiqueta), { target: { value: valor } });
const pulsar = (nombre: RegExp) => fireEvent.click(screen.getByRole("button", { name: nombre }));
const guardado = () => String(tablas.brain_memory_files[0].content);

async function ponerPorPantalla() {
  await waitFor(() => screen.getByRole("button", { name: /Poner cifrado/ }));
  pulsar(/Poner cifrado/);
  escribir(/Contraseña nueva/, FRASE);
  expect(screen.getByRole("button", { name: /Continuar/ })).toBeDisabled();
  escribir(/Repite la contraseña/, FRASE);
  pulsar(/Continuar/);
  const codigo = (await screen.findByTestId("codigo-recuperacion", {}, { timeout: 5000 })).textContent!;
  // Hasta demostrar que se apuntó el código no se cifra nada.
  expect(screen.getByRole("button", { name: /Cifrar ahora/ })).toBeDisabled();
  expect(guardado()).toBe("mi alma");
  escribir(/últimos 4 caracteres/, codigo.slice(-4));
  pulsar(/Cifrar ahora/);
  await waitFor(() => screen.getByRole("button", { name: /Cerrar aquí/ }), { timeout: 5000 });
  return codigo;
}

beforeEach(() => {
  reiniciarBase();
  _reiniciarLlavero();
  _reiniciarCifradoCerebros();
  window.localStorage.clear();
  tablas.brains.push({ id: "b1", owner: "yo", name: "Mío", scope: "account", config: {} });
  tablas.brain_memory_files.push({ id: "f1", owner: "yo", brain_id: "b1", name: "soul.md", content: "mi alma", meta: {}, server_config: {}, source: "starseed", sync: true, updated_at: "t0" });
});
afterEach(cleanup);

describe("panel de cifrado", () => {
  it("poner, cerrar y volver a abrir con el código", async () => {
    montar(<CifradoCerebroPanel brainId="b1" publico={false} />);
    const codigo = await ponerPorPantalla();
    expect(esCifrado(guardado())).toBe(true);
    expect(screen.queryByTestId("codigo-recuperacion")).toBeNull();
    pulsar(/Cerrar aquí/);
    await waitFor(() => screen.getByLabelText(/Contraseña o código/));
    escribir(/Contraseña o código/, "no es esta frase");
    pulsar(/^Abrir$/);
    await screen.findByText(/no es correcto/, {}, { timeout: 5000 });
    escribir(/Contraseña o código/, codigo);
    pulsar(/^Abrir$/);
    await waitFor(() => screen.getByRole("button", { name: /Cerrar aquí/ }), { timeout: 5000 });
  }, 30_000);

  it("en un cerebro público explica qué protege cada opción", async () => {
    montar(<CifradoCerebroPanel brainId="b1" publico />);
    await waitFor(() => screen.getByRole("button", { name: /Poner cifrado/ }));
    pulsar(/Poner cifrado/);
    expect(screen.getByText(/sin la contraseña solo se ven nombres/)).toBeInTheDocument();
    pulsar(/Quien pueda leer el cerebro/);
    expect(screen.getByText(/no lo oculta a sus lectores ni a StarSeed/)).toBeInTheDocument();
  });

  it("una memoria dañada no ofrece contraseña", () => {
    montar(<AvisoCifrado marca={{ estado: "danado", llave: "x", sobres: [] }} />);
    expect(screen.queryByLabelText(/Contraseña/)).toBeNull();
    expect(screen.getByText(/está dañada/)).toBeInTheDocument();
  });
});

describe("copias de este aparato", () => {
  it("lo que había en claro se limpia y lo que queda en cola va cifrado", async () => {
    await exportBrainMemory("b1");
    const f = (await listMemoryFiles("b1"))[0];
    window.localStorage.setItem("starseed.brain.b1.conflicts.v1", JSON.stringify([{ id: "c1", fileId: "f1", fileName: "soul.md", localContent: "local en claro", remoteContent: "remoto en claro", resolved: false }]));
    montar(<CifradoCerebroPanel brainId="b1" publico={false} />);
    await ponerPorPantalla();
    await protegerCopiasLocales("b1");
    const todo = () => JSON.stringify(Object.values({ ...window.localStorage }));
    expect(todo()).not.toMatch(/mi alma|en claro/);
    expect(readMirror("b1").map((m) => esCifrado(m.content))).toEqual([true]);
    expect((await abrirConflictos("b1"))[0]).toMatchObject({ localContent: "local en claro", remoteContent: "remoto en claro" });

    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(false);
    await writeMemoryContentResilient(f, "escrito sin red");
    expect(readOfflineQueue("b1")).toHaveLength(1);
    expect(esCifrado(readOfflineQueue("b1")[0].content)).toBe(true);
    expect(todo()).not.toContain("escrito sin red");
    vi.restoreAllMocks();

    _reiniciarLlavero();
    expect((await abrirConflictos("b1"))[0]).toMatchObject({ cerrado: true, localContent: "" });
    expect((await writeMemoryContentResilient(f, "a ciegas")).motivo).toBeTruthy();
    expect(todo()).not.toContain("a ciegas");
    expect(readMirror("b1").every((m) => esCifrado(m.content))).toBe(true);
  }, 30_000);
});
