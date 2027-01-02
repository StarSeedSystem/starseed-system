import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RenderUiSpec } from "../render-uispec";
import type { UiSpec } from "@/lib/nucleo/ui-spec";

afterEach(cleanup);
const spec = (bloques: unknown[]) => ({ version: 1, superficie: "os:capa", titulo: "Compra", bloques }) as unknown as UiSpec;

describe("RenderUiSpec", () => {
  it("pinta panel, lista y texto", () => {
    render(<RenderUiSpec spec={spec([{ tipo: "panel", id: "p", props: { titulo: "Hoy" }, hijos: [
      { tipo: "lista", id: "l", props: { elementos: ["Pan", "Té"] } }, { tipo: "texto", id: "t", props: { contenido: "Sin prisa" } },
    ] }])} />);
    for (const t of ["Compra", "Hoy", "Pan", "Té", "Sin prisa"]) expect(screen.getByText(t)).toBeTruthy();
  });
  it("el HTML es texto y solo se enlaza dentro del OS", () => {
    const { container } = render(<RenderUiSpec spec={spec([
      { tipo: "texto", id: "t", props: { contenido: "<img src=x onerror=1>" } },
      { tipo: "embebido", id: "e", props: { ruta: "//malo.example", titulo: "Fuera" } },
      { tipo: "embebido", id: "d", props: { ruta: "/calendario", titulo: "Calendario" } },
    ])} />);
    expect(container.querySelector("img")).toBeNull();
    expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["/calendario"]);
  });
});
