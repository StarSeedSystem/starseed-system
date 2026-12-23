// @vitest-environment jsdom
/**
 * NEN1222J · la tarjeta «Servidor de tus llamadas y estaciones»: elegir el servidor de cada
 * sesión, listar nodos, medirlos de verdad y guardar. Sin red real: el `fetch` va inyectado
 * (`OpcionesNodo.fetch`), los valores sensibles se generan al correr y no hay esperas largas.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AjustesNodos, SIN_NODOS, motivoDireccion } from "../ajustes-nodos";
import { guardarNodo, listarNodos, type NodoEncuentro } from "@/lib/nodos-encuentro/nodos";

const azar = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");
/** Token de ≥ 32 caracteres hecho al correr: nada con forma de clave vive en este archivo. */
const tokenDePrueba = () => azar(32);
/** Rango reservado de ejemplo: no es la dirección de ningún nodo de verdad. */
const urlPrivada = `http://192.168.90.10:8788`;
const urlPublica = () => `https://caja-${azar(4)}.example.com`;

const fetchSalud = (turn: boolean) =>
  vi.fn<typeof fetch>(async () =>
    new Response(
      JSON.stringify({ ok: true, nombre: "Maggabox", modo: "privado", version: 1, llamadas: true, estaciones: true, turn }),
      { status: 200 },
    ),
  );
const fetchMudo = vi.fn<typeof fetch>(async () => {
  throw new TypeError("la red no va");
});

const escribir = (id: string, valor: string) => fireEvent.change(screen.getByTestId(id), { target: { value: valor } });
const anadir = (nombre: string, url: string, modo: "privado" | "publico", token?: string) => {
  escribir("ajustes-nodos-nombre", nombre);
  escribir("ajustes-nodos-url", url);
  fireEvent.click(screen.getByTestId(`ajustes-nodos-modo-${modo}`));
  if (token) escribir("ajustes-nodos-token", token);
  fireEvent.click(screen.getByTestId("ajustes-nodos-anadir"));
};
const primerId = () => listarNodos()[0]?.id ?? "";
const sembrar = (p: Partial<NodoEncuentro> = {}) =>
  guardarNodo({ nombre: "Caja", url: urlPrivada, modo: "privado", token: tokenDePrueba(), ...p })!;

beforeEach(() => {
  window.localStorage.clear();
});

describe("motivoDireccion · por qué una dirección no vale", () => {
  it("https y http en tu propia red valen; la pública sin https se rechaza con su motivo", () => {
    expect(motivoDireccion(urlPublica())).toBeNull();
    expect(motivoDireccion(urlPrivada)).toBeNull();
    const motivo = motivoDireccion(`http://caja-${azar(4)}.example.com`);
    expect(motivo).toBeTruthy();
    expect(motivo).toMatch(/https/);
  });
});

describe("AjustesNodos · la tarjeta del servidor de la sesión", () => {
  it("sin nodos, las opciones de nodo van apagadas con su motivo; al añadir uno se encienden", () => {
    render(<AjustesNodos />);
    expect((screen.getByTestId("ajustes-nodos-llamada-solo-nodo") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("ajustes-nodos-estacion-nodo") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("ajustes-nodos-motivo-llamada").textContent).toBe(SIN_NODOS);
    anadir("Caja", urlPublica(), "publico");
    expect((screen.getByTestId("ajustes-nodos-llamada-solo-nodo") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId("ajustes-nodos-motivo-llamada")).toBeNull();
    cleanup();
  });

  it("añadir y elegir se guarda y sobrevive a remontar", () => {
    render(<AjustesNodos />);
    anadir("Caja", urlPublica(), "publico");
    const id = primerId();
    expect(screen.getByTestId(`ajustes-nodos-item-${id}`)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("ajustes-nodos-llamada-solo-nodo"));
    expect(screen.getByTestId("ajustes-nodos-llamada-solo-nodo").getAttribute("aria-pressed")).toBe("true");
    cleanup();
    render(<AjustesNodos />);
    expect(screen.getByTestId(`ajustes-nodos-item-${id}`)).toBeInTheDocument();
    expect(screen.getByTestId("ajustes-nodos-llamada-solo-nodo").getAttribute("aria-pressed")).toBe("true");
    expect(listarNodos()[0]?.nombre).toBe("Caja");
    cleanup();
  });

  it("un nodo que no responde no sale como conectado: solo el fallo medido, y nada antes de medir", async () => {
    sembrar();
    render(<AjustesNodos opciones={{ fetch: fetchMudo }} />);
    const id = primerId();
    expect(screen.queryByTestId(`ajustes-nodos-prueba-${id}`)).toBeNull();
    fireEvent.click(screen.getByTestId(`ajustes-nodos-probar-${id}`));
    const linea = await screen.findByTestId(`ajustes-nodos-prueba-${id}`);
    expect(linea.textContent?.trim()).toBe("El nodo no responde.");
    expect(document.body.textContent).not.toMatch(/Responde en \d+ ms/);
    expect(document.body.textContent).not.toContain("conectado");
    cleanup();
  });

  it("un nodo que responde enseña lo medido: el tiempo y si tiene TURN", async () => {
    sembrar();
    render(<AjustesNodos opciones={{ fetch: fetchSalud(true) }} />);
    const id = primerId();
    fireEvent.click(screen.getByTestId(`ajustes-nodos-probar-${id}`));
    expect((await screen.findByTestId(`ajustes-nodos-prueba-${id}`)).textContent).toMatch(
      /Responde en \d+ ms · con retransmisión TURN/,
    );
    cleanup();
  });

  it("el token no se vuelve a enseñar: el campo se vacía y no aparece en la pantalla", () => {
    const tok = tokenDePrueba();
    render(<AjustesNodos />);
    anadir("Caja", urlPrivada, "privado", tok);
    expect(listarNodos()[0]?.token).toBe(tok);
    expect((screen.getByTestId("ajustes-nodos-token") as HTMLInputElement).value).toBe("");
    expect(document.body.textContent).not.toContain(tok);
    expect(document.body.innerHTML).not.toContain(tok);
    cleanup();
  });

  it("quitar pide confirmación: «No» lo deja estar y confirmar lo quita de verdad", () => {
    sembrar({ modo: "publico", token: undefined });
    render(<AjustesNodos />);
    const id = primerId();
    fireEvent.click(screen.getByTestId(`ajustes-nodos-quitar-${id}`));
    expect(screen.getByTestId(`ajustes-nodos-item-${id}`)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId(`ajustes-nodos-noquitar-${id}`));
    expect(listarNodos()).toHaveLength(1);
    fireEvent.click(screen.getByTestId(`ajustes-nodos-quitar-${id}`));
    fireEvent.click(screen.getByTestId(`ajustes-nodos-confirmar-${id}`));
    expect(listarNodos()).toHaveLength(0);
    expect(screen.queryByTestId(`ajustes-nodos-item-${id}`)).toBeNull();
    cleanup();
  });

  it("una dirección pública sin https se rechaza con motivo y no se guarda", () => {
    render(<AjustesNodos />);
    anadir("Caja", `http://caja-${azar(4)}.example.com`, "publico");
    expect(screen.getByTestId("ajustes-nodos-error").textContent).toMatch(/https/);
    expect(listarNodos()).toHaveLength(0);
    cleanup();
  });
});
