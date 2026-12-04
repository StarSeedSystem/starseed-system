/**
 * GUI1021G · Las tarjetas de la Guía de la red usan la fuente única de textos.
 * Cada ruta nueva abre su explicación (cuerpo, puntos y pregunta a Aurora) y
 * ninguna tarjeta habla de «varios cerebros».
 *
 * Se prueba por el componente real (`AreasExplicadas` + las `AREAS` del
 * asistente), no por funciones auxiliares: así se comprueba que la fuente
 * única está de verdad aplicada en la guía, no solo exportada.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Sparkles } from "lucide-react";

vi.mock("@/context/appearance-context", () => ({
  useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }),
}));
import { AreasExplicadas, type AreaTip } from "../areas-explicadas";
import { TODOS_LOS_TEMAS } from "@/lib/onboarding/guia-temas-red";
import { AREAS } from "../onboarding-wizard";

afterEach(() => cleanup());

const area = (path: string, label: string): AreaTip => ({
  path,
  label,
  icon: Sparkles,
  tip: "tip de prueba",
  accent: "text-cyan-300",
});

/** El tema de una ruta se reconoce por su `ruta` (fuente única, §3). */
const temaDe = (ruta: string) => TODOS_LOS_TEMAS.find((t) => t.ruta === ruta);

const RUTAS: Array<[string, string]> = [
  ["/protomolecula", "Protomolécula"],
  ["/network/politics", "Política"],
  ["/network/education", "Educación"],
  ["/network/culture", "Cultura"],
  ["/genesis", "Genesis"],
  ["/cerebro", "Cerebro"],
];

describe("Guía de la red · tarjetas con los temas nuevos (GUI1021G)", () => {
  it("cada ruta nueva está en AREAS con icono y tip", () => {
    for (const [ruta] of RUTAS) {
      const tarjeta = AREAS.find((a) => a.path === ruta);
      expect(tarjeta, `falta la tarjeta ${ruta}`).toBeDefined();
      expect(tarjeta?.icon).toBeTruthy();
      expect(tarjeta?.tip.length).toBeGreaterThan(0);
    }
  });

  it("cada ruta nueva abre su explicación al pulsar la tarjeta", () => {
    for (const [ruta] of RUTAS) {
      const tema = temaDe(ruta);
      expect(tema, `sin tema para ${ruta}`).toBeDefined();
      if (!tema) continue;
      const tarjeta = AREAS.find((a) => a.path === ruta);
      expect(tarjeta, `falta la tarjeta ${ruta}`).toBeDefined();
      if (!tarjeta) continue;
      const { unmount } = render(
        <AreasExplicadas areas={[tarjeta]} onIr={() => {}} />,
      );
      fireEvent.click(screen.getByRole("button", { name: new RegExp(tarjeta.label) }));
      expect(screen.getByText(tema.cuerpo)).toBeTruthy();
      for (const punto of tema.puntos) {
        expect(screen.getByText(punto)).toBeTruthy();
      }
      expect(screen.getByText(tema.preguntaAurora)).toBeTruthy();
      unmount();
    }
  });

  it("Librería, Red Mesh y el antiguo /cerebros también usan sus temas", () => {
    const casos: Array<[string, string, string]> = [
      ["/library", "Librería", "libreria-biblioteca"],
      ["/red-mesh", "Redes mesh", "malla"],
      ["/cerebros", "Cerebros", "neuronas-cerebro"],
    ];
    for (const [ruta, label, clave] of casos) {
      const tema = TODOS_LOS_TEMAS.find((t) => t.key === clave);
      expect(tema, `sin tema ${clave}`).toBeDefined();
      if (!tema) continue;
      const { unmount } = render(
        <AreasExplicadas areas={[area(ruta, label)]} onIr={() => {}} />,
      );
      fireEvent.click(screen.getByRole("button", { name: new RegExp(label) }));
      expect(screen.getByText(tema.cuerpo)).toBeTruthy();
      unmount();
    }
  });

  it("ninguna tarjeta habla de «varios cerebros»", () => {
    const texto = AREAS.map((a) => `${a.label} ${a.tip}`).join(" ");
    expect(texto).not.toMatch(/varios cerebros/i);
    expect(AREAS.some((a) => a.path === "/cerebros")).toBe(false);
    expect(AREAS.find((a) => a.path === "/cerebro")?.tip).toMatch(
      /un cerebro por cuenta/i,
    );
  });
});
