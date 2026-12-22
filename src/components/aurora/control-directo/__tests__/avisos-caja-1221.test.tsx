/**
 * FAJ1221D · Avisos en la caja del orbe (FF-APP-23..24)
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `PopoverView.swift` (shortcutNotice, updateNotice)
 */

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControladorControlUI } from "@/lib/control-directo/control-ui";
import { crearPlanificadorFalso } from "@/lib/control-directo/sesion";
import { ajustesPorDefecto, aplicarParcheControl } from "@/lib/control-directo/perfil";
import { CompaneroControl } from "../companero-control";

const decisorTranquilo = async () => ({
  esParaMi: true,
  yaHecho: false,
  esRiesgoso: false,
  planViejo: false,
  riesgo: 0,
});

function almacen(inicial: ReturnType<typeof ajustesPorDefecto>) {
  let a = inicial;
  return {
    leer: () => a,
    guardar: vi.fn((p: Parameters<typeof aplicarParcheControl>[1]) => {
      a = aplicarParcheControl(a, p);
      return a;
    }),
    get actual() {
      return a;
    },
  };
}

function pedirPorLaCaja(texto: string) {
  const caja = screen.getByRole("dialog", { name: "Control directo de Astraura" });
  fireEvent.change(within(caja).getByLabelText("Pide a Astraura que haga algo"), { target: { value: texto } });
  fireEvent.click(within(caja).getByRole("button", { name: "Pedir" }));
}

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

describe("avisos FF-APP-23..24: atajo ocupado y actualización", () => {
  it("con atajo ocupado muestra el aviso y oculta el de actualización", async () => {
    document.body.innerHTML = '<button id="b" style="position:absolute">Guardar</button>';
    const a = almacen(ajustesPorDefecto());
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: () => null,
      extra: {
        planificador: crearPlanificadorFalso([["done"]]),
        decisor: decisorTranquilo,
        bloqueos: () => ({ registrar: () => {}, esBloqueado: () => false }),
      } as any,
    });

    render(<CompaneroControl controlador={c} />);
    act(() => c.abrir("orbe"));

    c.establecerAvisos(
      "El atajo X ya lo usa otra cosa: cámbialo en Ajustes",
      "Hay una versión nueva de Freefall en la Librería",
    );

    await waitFor(() => {
      const textoAviso = screen.queryByText("El atajo X ya lo usa otra cosa: cámbialo en Ajustes");
      expect(textoAviso).toBeTruthy();
      const textoActualizacion = screen.queryByText("Hay una versión nueva de Freefall en la Librería");
      expect(textoActualizacion).toBeNull();
      const enlace = screen.queryByText("Ver en la Librería");
      expect(enlace).toBeNull();
    });
  });

  it("cerrar el aviso y volver a renderizar con el mismo estado no lo enseña", async () => {
    const a = almacen(ajustesPorDefecto());
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: () => null,
      extra: {
        planificador: crearPlanificadorFalso([["done"]]),
        decisor: decisorTranquilo,
        bloqueos: () => ({ registrar: () => {}, esBloqueado: () => false }),
      } as any,
    });

    render(<CompaneroControl controlador={c} />);
    act(() => c.abrir("orbe"));

    c.establecerAvisos("El atajo está ocupado", null);

    await waitFor(() => {
      expect(screen.queryByText("El atajo está ocupado")).toBeTruthy();
    });

    const cerrar = screen.getByRole("button", { name: "Cerrar aviso" });
    fireEvent.click(cerrar);

    await waitFor(() => {
      expect(screen.queryByText("El atajo está ocupado")).toBeNull();
    });

    c.establecerAvisos("El atajo está ocupado", null);
    await waitFor(() => {
      expect(screen.queryByText("El atajo está ocupado")).toBeNull();
    });
  });

  it("sin avisos no se pinta ningún contenedor extra", async () => {
    const a = almacen(ajustesPorDefecto());
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: () => null,
      extra: {
        planificador: crearPlanificadorFalso([["done"]]),
        decisor: decisorTranquilo,
        bloqueos: () => ({ registrar: () => {}, esBloqueado: () => false }),
      } as any,
    });

    render(<CompaneroControl controlador={c} />);
    act(() => c.abrir("orbe"));

    expect(screen.queryByText("Aviso")).toBeNull();
    expect(screen.queryByText("Actualización")).toBeNull();
  });

  it("aviso de actualización con enlace a la Librería", async () => {
    const a = almacen(ajustesPorDefecto());
    const c = new ControladorControlUI({
      leerAjustes: a.leer,
      guardarAjustes: a.guardar,
      objetivo: () => null,
      extra: {
        planificador: crearPlanificadorFalso([["done"]]),
        decisor: decisorTranquilo,
        bloqueos: () => ({ registrar: () => {}, esBloqueado: () => false }),
      } as any,
    });

    render(<CompaneroControl controlador={c} />);
    act(() => c.abrir("orbe"));

    c.establecerAvisos(null, "Hay una versión nueva de Freefall en la Librería");

    await waitFor(() => {
      expect(screen.queryByText("Hay una versión nueva de Freefall en la Librería")).toBeTruthy();
      const enlace = screen.queryByText("Ver en la Librería");
      expect(enlace).toBeTruthy();
      expect(enlace?.closest("a")?.getAttribute("href")).toBe("https://starseed-os.vercel.app/library");
    });
  });
});