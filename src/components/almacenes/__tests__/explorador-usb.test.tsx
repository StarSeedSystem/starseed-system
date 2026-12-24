/** Explorador de la USB StarSeed Viva (USV1223B): abre en la ventana nativa y dice qué se puede sin la USB. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
const replace = vi.fn();
let ruta = "";
const router = { push, replace };
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(ruta ? { ruta } : {}) }));
vi.mock("@/context/appearance-context", () => ({ useAppearance: () => ({ config: { themeStore: { activeMode: "ninguno" }, styling: {}, liquidGlass: {} } }) }));
vi.mock("@/lib/brains/brains", () => ({
  listarCerebros: async () => ({ ok: true, brains: [{ id: "c", name: "USB", config: { almacen: { idVolumen: "E", carpetas: [{ ruta: "1-StarSeed-OS", que: "Código", tambienEn: ["GitHub"], estado: "al-dia" }] } } }] }),
}));
vi.mock("@/lib/metagenesis/motor", () => ({ leerMotor: vi.fn(), leerMotores: vi.fn(), sondearMotor: vi.fn(), proveedorTokenDeLaSesion: () => async () => "t" }));
vi.mock("@/lib/metagenesis/accesos", () => ({ miAccesoMetaGenesis: vi.fn() }));
const conexion = vi.fn();
vi.mock("@/lib/metagenesis/conexion", () => ({ comprobarConexion: () => conexion() }));

import { leerEntrantes } from "@/lib/abrir-con/entrada";
import { olvidarPuerta } from "@/lib/usb-viva/cliente";
import { ExploradorUsb } from "../explorador-usb";

const archivo = { nombre: "notas.md", ruta: "viva/4-Otros/notas.md", tipo: "archivo", bytes: 4, modificadoMs: 1 };
const carpeta = (origen: string) => ({ ruta: "viva/4-Otros", origen, tambienEn: ["Maggabox"], que: "Otros", listaDe: 1, entradas: [archivo, { ...archivo, nombre: ".env", ruta: "viva/4-Otros/.env", cerrado: true }] });
const red = vi.fn();

describe("explorador de la USB", () => {
  beforeEach(() => {
    ruta = "viva/4-Otros";
    olvidarPuerta();
    push.mockReset();
    replace.mockReset();
    conexion.mockReset().mockResolvedValue({ fase: "conectado", base: "https://m.trycloudflare.com" });
    red.mockReset().mockImplementation(async (u: string) => {
      const q = new URL(u).searchParams;
      if (q.get("accion") === "estado") return Response.json({ conocida: true, conectada: true, volumenes: [], carpetas: [], trabajos: [], aperturas: [], modelos: [] });
      return q.get("accion") === "archivo" ? { ok: true, status: 200, headers: new Headers(), blob: async () => new Blob(["hola"]) } : Response.json(carpeta("usb"));
    });
    vi.stubGlobal("fetch", red);
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("abre el archivo en la ventana nativa, con su información y sus vínculos, y con la sesión solo en la cabecera", async () => {
    render(<ExploradorUsb />);
    fireEvent.click(await screen.findByRole("button", { name: /notas\.md/ }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/abrir-con"));
    const a = leerEntrantes()[0];
    expect(a).toMatchObject({ nombre: "notas.md", origen: "cerebro" });
    expect(a.datos).toEqual(expect.arrayContaining([{ etiqueta: "También en Maggabox", valor: "Abrir Maggabox", enlace: "/library" }]));
    expect((await a.archivo()).size).toBe(4);
    for (const [url, o] of red.mock.calls) {
      expect(String(url)).not.toContain("Bearer");
      expect([new Headers(o.headers).get("Authorization"), o.credentials]).toEqual(["Bearer t", "omit"]);
    }
  });

  it("una clave se ve pero no se puede abrir", async () => {
    render(<ExploradorUsb />);
    expect(await screen.findByText(/no se abre desde aquí/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /\.env/ })).toBeNull();
  });

  it("sin la USB enseña la lista sin prometer que se abre", async () => {
    red.mockImplementation(async () => Response.json({ ...carpeta("lista"), conocida: true, volumenes: [] }));
    render(<ExploradorUsb />);
    expect(await screen.findByText(/hay que conectarla a la Mac/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /notas\.md/ })).toBeNull();
  });

  it("con la Mac apagada dice en qué otros sitios está", async () => {
    conexion.mockResolvedValue({ fase: "mac-apagada" });
    render(<ExploradorUsb />);
    expect(await screen.findByText(/está apagada o sin internet/)).toBeTruthy();
    expect((await screen.findByText("GitHub")).getAttribute("href")).toContain("github.com");
  });

  it("una cuenta sin acceso no ve nada de la USB", async () => {
    conexion.mockResolvedValue({ fase: "no-miembro" });
    render(<ExploradorUsb />);
    expect(await screen.findByText(/no tiene acceso de desarrollo/)).toBeTruthy();
    expect(red).not.toHaveBeenCalled();
  });
});
