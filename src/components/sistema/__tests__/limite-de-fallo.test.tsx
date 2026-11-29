/**
 * SEN1128 · El límite de fallo aísla una sección, deja reintentar y registra la pila de componentes.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const h = vi.hoisted(() => ({ registrados: [] as unknown[] }));
vi.mock("@/lib/control-remoto/aviso-fallo-remoto", async (orig) => {
  const real = await orig<typeof import("@/lib/control-remoto/aviso-fallo-remoto")>();
  return {
    ...real,
    registrarYAvistarFallo: async (d: unknown) => {
      h.registrados.push(d);
    },
  };
});

import { LimiteDeFallo } from "../limite-de-fallo";
import { datosDelFallo, pilaComponentesCorta, type DetalleFallo } from "@/lib/control-remoto/aviso-fallo-remoto";

let romper = true;
function PanelRoto() {
  if (romper) throw new Error("Maximum update depth exceeded");
  return <p>panel sano</p>;
}

beforeEach(() => {
  romper = true;
  h.registrados = [];
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SEN1128 · LimiteDeFallo", () => {
  it("aísla la sección: sale la tarjeta y el resto de la página sigue", () => {
    render(
      <div>
        <p>cabecera viva</p>
        <LimiteDeFallo seccion="senales/mapa">
          <PanelRoto />
        </LimiteDeFallo>
        <p>pie vivo</p>
      </div>,
    );
    expect(screen.getByText("cabecera viva")).toBeInTheDocument();
    expect(screen.getByText("pie vivo")).toBeInTheDocument();
    expect(screen.getByText("Esta parte no se pudo mostrar")).toBeInTheDocument();
    expect(screen.getByTestId("limite-de-fallo")).toHaveAttribute("data-seccion", "senales/mapa");
    expect(screen.getByTestId("limite-de-fallo").textContent).toMatch(/ref [0-9a-f]{4}/);
  });

  it("«Reintentar» vuelve a montar la sección", () => {
    render(
      <LimiteDeFallo seccion="senales/antenas">
        <PanelRoto />
      </LimiteDeFallo>,
    );
    romper = false;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(screen.getByText("panel sano")).toBeInTheDocument();
    expect(screen.queryByTestId("limite-de-fallo")).not.toBeInTheDocument();
  });

  it("registra el fallo con la pila de componentes y la sección", () => {
    const alFallar = vi.fn();
    render(
      <LimiteDeFallo seccion="senales/lista" alFallar={alFallar}>
        <PanelRoto />
      </LimiteDeFallo>,
    );
    expect(h.registrados).toHaveLength(1);
    const d = h.registrados[0] as DetalleFallo;
    expect(d.seccion).toBe("senales/lista");
    expect(d.mensaje).toContain("Maximum update depth");
    expect(d.componentes).toContain("PanelRoto");
    expect(alFallar).toHaveBeenCalledTimes(1);
    const datos = datosDelFallo(d);
    expect(datos.componentes).toContain("PanelRoto");
    expect(datos.seccion).toBe("senales/lista");
  });

  it("variante invisible: si cae no pinta nada (piezas globales)", () => {
    const { container } = render(
      <LimiteDeFallo seccion="global/banda-control" variante="invisible">
        <PanelRoto />
      </LimiteDeFallo>,
    );
    expect(container.innerHTML).toBe("");
    expect(h.registrados).toHaveLength(1);
  });

  it("pilaComponentesCorta deja solo nombres, sin rutas", () => {
    const pila = "\n    at PanelRoto (https://x.app/_next/a.js:1:1)\n    at LimiteDeFallo (b.js:2:2)\n    at SignalsCenter (c.js:3:3)";
    expect(pilaComponentesCorta(pila)).toBe("PanelRoto < LimiteDeFallo < SignalsCenter");
    expect(pilaComponentesCorta("\n    in PanelRoto\n    in div")).toBe("PanelRoto < div");
    expect(pilaComponentesCorta(undefined)).toBe("");
  });
});
