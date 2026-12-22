/**
 * (ACT1222A) La prueba.91 no se ofreció sola: se busca al volver a la app, nunca encima de una actualización en marcha, y en
 * Android el APK se baja antes de que lo pidan, solo con internet sin límite de datos.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const m = vi.hoisted(() => ({ publicada: null as string | null, sinLimite: true, buscadas: 0 }));
const apk = vi.hoisted(() => ({ actualizar: vi.fn(), instalar: vi.fn() }));

vi.mock("@/lib/actualizaciones/comprobar", () => ({
  comprobarActualizacion: async () => {
    m.buscadas++;
    const { guardarUltimaComprobacion } = await import("@/lib/actualizaciones/ultima-comprobacion");
    guardarUltimaComprobacion({ resultado: m.publicada ? "disponible" : "al-dia", instalada: "0.6.1-prueba.90", publicada: m.publicada, texto: "" } as never);
    return {
      medio: "android",
      instalada: "0.6.1-prueba.90",
      fecha: "",
      notas: "",
      canal: "pruebas",
      decision: m.publicada ? { tipo: "ventana", version: m.publicada, apk: null } : { tipo: "nada" },
    };
  },
}));
vi.mock("@/lib/actualizaciones/descarga-previa", () => ({ conexionSinLimite: async () => m.sinLimite }));
vi.mock("@/lib/nativa/actualizador-apk", async (original) => ({
  ...(await original<typeof import("@/lib/nativa/actualizador-apk")>()),
  actualizarApkEnApp: apk.actualizar,
  instalarApkDescargado: apk.instalar,
  leerEstadoApk: async () => null,
}));
vi.mock("@/lib/neurons/pedir-actualizacion", async (original) => ({
  ...(await original<typeof import("@/lib/neurons/pedir-actualizacion")>()),
  iniciarEscuchaPedidos: () => () => undefined,
}));

import { AvisoActualizacion } from "../aviso-actualizacion";
import { AppearanceProvider } from "@/context/appearance-context";

const NUEVA = "0.6.1-prueba.91";
const estadoApk = (fase: string) => ({ estado: "ok", final: { fase, version: NUEVA, t: 1 } });
const pintar = () => render(<AppearanceProvider><AvisoActualizacion inicioMs={0} /></AppearanceProvider>);
const volverALaApp = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));
let reloj: ReturnType<typeof vi.spyOn> | null = null;
const pasan = (min: number) => {
  const t = Date.now() + min * 60_000;
  reloj?.mockRestore();
  reloj = vi.spyOn(Date, "now").mockReturnValue(t);
};

beforeEach(() => {
  window.localStorage.clear();
  m.publicada = null;
  m.sinLimite = true;
  m.buscadas = 0;
  apk.actualizar.mockReset().mockResolvedValue(estadoApk("lista"));
  apk.instalar.mockReset().mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  reloj?.mockRestore();
  reloj = null;
});

describe("(ACT1222A) una versión nueva se ofrece sola", () => {
  it("al volver a la app busca y abre la ventana; recién buscada, no repite", async () => {
    pintar();
    await waitFor(() => expect(m.buscadas).toBe(1));
    m.publicada = NUEVA;
    await volverALaApp();
    expect(m.buscadas).toBe(1);
    pasan(3);
    await volverALaApp();
    expect(await screen.findByText("Hay una versión nueva")).toBeInTheDocument();
    expect(m.buscadas).toBe(2);
  });

  it("sin límite de datos la baja sola, sin instalar, y el botón pasa a «Instalar»", async () => {
    m.publicada = NUEVA;
    pintar();
    const boton = await screen.findByRole("button", { name: /^instalar/i });
    expect(apk.actualizar).toHaveBeenCalledTimes(1);
    expect(apk.actualizar).toHaveBeenCalledWith({ instalar: false });
    expect(apk.instalar).not.toHaveBeenCalled();
    await userEvent.click(boton);
    expect(apk.instalar).toHaveBeenCalledTimes(1);
  });

  it("con datos limitados no baja nada hasta que la persona lo pide", async () => {
    m.sinLimite = false;
    m.publicada = NUEVA;
    pintar();
    const boton = await screen.findByRole("button", { name: /actualizar ahora/i });
    await act(async () => undefined);
    expect(apk.actualizar).not.toHaveBeenCalled();
    apk.actualizar.mockResolvedValue(estadoApk("instalador"));
    await userEvent.click(boton);
    expect(apk.actualizar.mock.calls[0]?.[0]?.instalar).not.toBe(false);
  });

  it("si se pulsa mientras se bajaba sola, al terminar abre el instalador", async () => {
    let acabar: (v: unknown) => void = () => undefined;
    apk.actualizar.mockImplementationOnce(() => new Promise((r) => (acabar = r)));
    m.publicada = NUEVA;
    pintar();
    await waitFor(() => expect(apk.actualizar).toHaveBeenCalledTimes(1));
    await userEvent.click(await screen.findByRole("button", { name: /actualizar ahora/i }));
    await act(async () => acabar(estadoApk("lista")));
    expect(apk.actualizar).toHaveBeenCalledTimes(2);
    expect(apk.instalar).toHaveBeenCalledTimes(1);
  });

  it("volver del instalador de Android no reinicia la ventana", async () => {
    m.publicada = NUEVA;
    pintar();
    await userEvent.click(await screen.findByRole("button", { name: /^instalar/i }));
    pasan(30);
    await volverALaApp();
    expect(m.buscadas).toBe(1);
    expect(screen.getByRole("button", { name: /^instalar/i })).toBeInTheDocument();
  });
});
