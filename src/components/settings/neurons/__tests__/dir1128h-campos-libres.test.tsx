// @vitest-environment jsdom
/**
 * DIR1128H · Lo que Maggasukha vio el 28-11 en la ventana de neurona nueva: al borrar el nombre o el ID «se reescribe
 * automáticamente». Aquí queda fijado que lo borrado se queda borrado, que teclear en el ID no repone el nombre, y que
 * el color se elige libremente (selector universal y código), además de los colores básicos.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const TABLET = "e0b9faf2-aaaa-4000-8000-000000000001";
const mover = vi.hoisted(() => vi.fn(async () => ({ ok: true, anterior: "", nueva: "" })));

vi.mock("@/lib/neurons/neurons", () => ({
  NEURON_EVENT: "starseed:neurons",
  cambiarNeuronaDeEsteAparato: mover,
  nombreEsteAparato: () => "Tableta de Maggasukha",
  idUnicoEsteAparato: () => "tableta-e0b9",
  idReservadoEsteAparato: () => undefined,
  comprobarIdLibreEsteAparato: async () => "desconocido",
  guardarIdUnicoEsteAparato: async (id: string) => {
    window.localStorage.setItem("starseed.aparato.id-unico.v1", id);
    return { estado: "reservado", visible: id };
  },
  colorEsteAparato: () => "#0091ff",
  resolverAliasEsteMedio: () => TABLET,
  thisDeviceId: () => TABLET,
  listNeurons: vi.fn(async () => [{ id: TABLET, name: "Maggaboard", capabilities: {} }]),
}));
vi.mock("@/lib/neurons/aparato-este-medio", () => ({ aparatoDeEsteMedio: vi.fn(async () => null) }));

import { AparatoNuevoDialogo } from "../aparato-nuevo-dialogo";
import { SelectorColorAparato } from "@/components/neurons/selector-color-aparato";
import type { RevisionIdentidad } from "@/lib/neurons/revision-identidad";
import { AppearanceProvider } from "@/context/appearance-context";

const pintar = (revision?: RevisionIdentidad) =>
  render(<AppearanceProvider><AparatoNuevoDialogo revision={revision} version="prueba" /></AppearanceProvider>);

const aparato = (id: string, nombre: string) => ({ id, nombre }) as unknown as RevisionIdentidad["yo"];
const REVISION: RevisionIdentidad = {
  idNeurona: TABLET,
  nombreNeurona: "Maggaboard",
  yo: aparato("yo-aparato", "Teléfono"),
  otros: [aparato("otro-aparato", "Tableta")],
  yoSeUnioDespues: true,
  nombrePropuesto: "Teléfono de Maggasukha",
  otrosNombres: ["Tableta"],
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

describe("DIR1128H · ventana «comparte neurona»: los campos no se reescriben solos", () => {
  it("el nombre propuesto aparece una vez; al borrarlo se queda vacío y se puede escribir otro", async () => {
    pintar(REVISION);
    const nombre = await screen.findByLabelText("Nombre de la neurona propia");
    expect(nombre).toHaveValue("Teléfono de Maggasukha");
    await userEvent.clear(nombre);
    expect(nombre).toHaveValue("");
    await userEvent.type(nombre, "Maggadroid");
    expect(nombre).toHaveValue("Maggadroid");
  });

  it("el ID se puede vaciar y reescribir, y teclearlo no toca el nombre", async () => {
    pintar(REVISION);
    const id = await screen.findByLabelText("ID único de este aparato");
    await waitFor(() => expect(id).toHaveValue("tableta-e0b9"));
    const nombre = screen.getByLabelText("Nombre de la neurona propia");
    await userEvent.clear(nombre);
    await userEvent.type(nombre, "Maggadroid");
    await userEvent.clear(id);
    expect(id).toHaveValue("");
    await userEvent.type(id, "telefono-rojo");
    expect(id).toHaveValue("telefono-rojo");
    expect(nombre).toHaveValue("Maggadroid");
    await userEvent.click(screen.getByRole("button", { name: /Crear una neurona propia/ }));
    await waitFor(() => expect(mover).toHaveBeenCalledWith(null, "Maggadroid"));
    expect(window.localStorage.getItem("starseed.aparato.id-unico.v1")).toBe("telefono-rojo");
  });
});

describe("DIR1128H · ventana «aparato nuevo»: teclear el ID no repone el nombre", () => {
  it("nombre e ID se editan por separado y lo borrado no vuelve", async () => {
    pintar();
    await screen.findByText(/Este aparato es nuevo/);
    await userEvent.click(screen.getByRole("button", { name: /Crear una neurona nueva para este aparato/ }));
    const nombre = await screen.findByLabelText("Nombre de la neurona nueva");
    const id = screen.getByLabelText("ID único del aparato nuevo");
    await userEvent.clear(nombre);
    await userEvent.type(nombre, "Maggabox");
    await userEvent.clear(id);
    expect(id).toHaveValue("");
    await userEvent.type(id, "caja-1");
    expect(nombre).toHaveValue("Maggabox");
    expect(id).toHaveValue("caja-1");
  });
});

describe("DIR1128H · SelectorColorAparato: básicos + cualquier color", () => {
  it("ofrece los colores básicos, el selector universal y el código", async () => {
    const alCambiar = vi.fn();
    render(<SelectorColorAparato valor="#0091ff" alCambiar={alCambiar} etiqueta="Color de este aparato" />);
    expect(screen.getByRole("button", { name: "Azul" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Violeta" }));
    expect(alCambiar).toHaveBeenLastCalledWith("#8e4ec6");
    fireEvent.change(screen.getByTestId("color-libre"), { target: { value: "#12AB9F" } });
    expect(alCambiar).toHaveBeenLastCalledWith("#12ab9f");
    const codigo = screen.getByTestId("color-codigo");
    await userEvent.clear(codigo);
    await userEvent.type(codigo, "#ff00aa");
    expect(alCambiar).toHaveBeenLastCalledWith("#ff00aa");
  });

  it("un color libre queda marcado en el selector universal, no en un básico", () => {
    render(<SelectorColorAparato valor="#123456" alCambiar={() => {}} etiqueta="Color de este aparato" />);
    expect(screen.getAllByRole("button").every((b) => b.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(screen.getByTestId("color-libre")).toHaveValue("#123456");
    expect(screen.getByTestId("color-codigo")).toHaveValue("#123456");
  });
});
