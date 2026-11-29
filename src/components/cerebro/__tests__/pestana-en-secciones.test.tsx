import "@testing-library/jest-dom/vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, vi, afterEach } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
// @ts-ignore · importación en bruto de Vite
import hubFuente from "../cerebro-hub.tsx?raw";
import { PestanaEnSecciones } from "@/components/cerebro/pestana-en-secciones";
expect.extend(matchers);

afterEach(cleanup);

const PESTANAS = [
  ["memoria", "Memorias"],
  ["habilidades", "Habilidades"],
  ["contexto", "Contexto"],
  ["egos", "Personalidades"],
  ["conectores", "Conectores"],
  ["procesos", "Procesos activos"],
] as const;

describe("CER1128-DISEÑO · pestañas de Cerebros en secciones plegables", () => {
  for (const [id, etiqueta] of PESTANAS) {
    it(`${etiqueta}: contenido abierto, ajustes avanzados plegados y con acción real`, () => {
      const abrir = vi.fn();
      render(
        <PestanaEnSecciones pestana={id} etiqueta={etiqueta} onAbrirAjustes={abrir} almacen={null}>
          <p>contenido-{id}</p>
        </PestanaEnSecciones>,
      );
      expect(screen.getByText(`contenido-${id}`)).toBeVisible();
      const avanzado = screen.getAllByRole("button", { name: /Ajustes avanzados/ }).find((b) => b.hasAttribute("aria-expanded"))!;
      expect(avanzado).toHaveAttribute("aria-expanded", "false");
      fireEvent.click(avanzado);
      expect(avanzado).toHaveAttribute("aria-expanded", "true");
      fireEvent.click(screen.getByRole("button", { name: `Abrir los ajustes de ${etiqueta}` }));
      expect(abrir).toHaveBeenCalledTimes(1);
    });
  }

  it("el hub envuelve cada pestaña restante con PestanaEnSecciones", () => {
    const src = hubFuente as string;
    for (const [id] of PESTANAS) expect(src).toContain(`<PestanaEnSecciones pestana="${id}"`);
  });
});
