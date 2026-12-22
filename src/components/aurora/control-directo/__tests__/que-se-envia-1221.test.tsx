/**
 * FPR1221D · «Qué se envía y a quién» por tipo de dato, rol y proveedor (FF-CFG-42, FF-CFG-45,
 * FF-APP-05, FF-APP-72..73). Idea de Freefall (github.com/walidboulanouar/freefall, MIT, Walid
 * Boulanouar), `Disclosure.swift`; los casos son propios de StarSeed, no vectores copiados.
 */

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ControladorControlUI, type EstadoControlUI } from "@/lib/control-directo/control-ui";
import { aceptarReceptores, ajustesPorDefecto, aplicarParcheControl, guardarAjustesControl, type AjustesControlDirecto } from "@/lib/control-directo/perfil";
import { NADA_SALE, queSeEnvia } from "@/lib/control-directo/privacidad";
import { CompaneroCaja } from "../companero-caja";

const conPlan = (planificador: AjustesControlDirecto["capas"]["planificador"]) => aplicarParcheControl(ajustesPorDefecto(), { capas: { planificador } });
const SESION = [{ rol: "decisor" }, { rol: "planificador" }] as const;

describe("queSeEnvia · filas y frase", () => {
  it("con todo local la frase dice «Nada sale de esta neurona» y cada fila es local", () => {
    const r = queSeEnvia(conPlan("local"), [{ rol: "reflejo" }, ...SESION, { rol: "anclaje" }]);
    expect(r.frase).toBe("Nada sale de esta neurona");
    expect(r.filas.length).toBeGreaterThan(0);
    expect(r.filas.every((f) => f.local)).toBe(true);
  });

  it("con planificador «starseed» la frase incluye StarSeed, qué va, y que es una posibilidad", () => {
    const r = queSeEnvia(conPlan("starseed"), SESION);
    expect(r.frase).toBe("Puede salir: tu petición y los elementos de la pantalla → StarSeed (nube y servidores privados)");
    // El decisor sigue en local: no aparece como salida.
    expect(r.filas.filter((f) => !f.local).every((f) => f.rol === "planificador")).toBe(true);
  });

  it("«solo local» manda sobre la política de cada capa", () => {
    const a = aplicarParcheControl(conPlan("starseed"), { privacidad: { ...ajustesPorDefecto().privacidad, soloLocal: true } });
    expect(queSeEnvia(a, SESION).frase).toBe(NADA_SALE);
  });

  it("proveedor externo aceptado: sale su nombre, y «pantalla» solo si la capa ve", () => {
    const a = aceptarReceptores(conPlan("externo"), "2026-12-22T00:00:00.000Z");
    const conVista = queSeEnvia(a, [{ rol: "planificador", motor: "openrouter:qwen3-vl", vision: true }]);
    expect(conVista.filas).toContainEqual({ dato: "pantalla", rol: "planificador", receptor: "OpenRouter", local: false });
    expect(conVista.frase).toBe("Tu petición, los elementos de la pantalla y la imagen de la pantalla → OpenRouter");
    const sinVista = queSeEnvia(a, [{ rol: "planificador", motor: "groq-free:llama" }]);
    expect(sinVista.filas.map((f) => f.dato)).not.toContain("pantalla");
    expect(sinVista.frase).toContain("Groq");
  });

  it("un externo sin aceptar no se anuncia como posible; aceptado, sí", () => {
    const a = conPlan("externo");
    expect(queSeEnvia(a, SESION).frase).not.toContain("OpenRouter");
    expect(queSeEnvia(aceptarReceptores(a, "2026-12-22T00:00:00.000Z"), SESION).frase).toContain("OpenRouter");
  });

  it("nombres reales: Needle y Jev son de esta neurona; un motor desconocido cuenta como salida", () => {
    const a = conPlan("local");
    expect(queSeEnvia(a, [{ rol: "decisor", motor: "needle-wasm" }]).filas[0]).toMatchObject({ receptor: "Needle en esta neurona", local: true });
    expect(queSeEnvia(a, [{ rol: "decisor", motor: "jev" }]).filas[0].receptor).toBe("Jev en esta neurona");
    expect(queSeEnvia(a, [{ rol: "planificador", motor: "otra-empresa:x" }]).frase).toContain("→ otra-empresa");
    // `ollama-cloud` no es el Ollama de esta neurona.
    expect(queSeEnvia(a, [{ rol: "planificador", motor: "ollama-cloud:x" }]).frase).not.toBe(NADA_SALE);
  });

  it("el dictado del navegador cuenta como audio que puede salir", () => {
    const r = queSeEnvia(conPlan("local"), [{ rol: "oido", motor: "navegador" }, ...SESION]);
    expect(r.frase).toBe("Puede salir: tu voz → el servicio de voz del navegador");
  });
});

describe("la caja enseña la frase mientras corre la sesión", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  const c = new ControladorControlUI();
  const estado = (p: Partial<EstadoControlUI>): EstadoControlUI => ({ ...c.getSnapshot(), abierta: true, ...p });

  it("corriendo: la enseña; parada: no", () => {
    const { rerender } = render(<CompaneroCaja estado={estado({ corriendo: true })} controlador={c} />);
    expect(screen.getByTestId("que-se-envia").textContent).toContain("StarSeed");
    rerender(<CompaneroCaja estado={estado({ corriendo: false })} controlador={c} />);
    expect(screen.queryByTestId("que-se-envia")).toBeNull();
  });

  it("todo local: dice que nada sale", () => {
    guardarAjustesControl({ capas: { planificador: "local" } });
    render(<CompaneroCaja estado={estado({ corriendo: true })} controlador={c} />);
    expect(screen.getByTestId("que-se-envia").textContent).toBe("Nada sale de esta neurona");
  });

  it("al dictar avisa del audio, también con todo local", () => {
    vi.stubGlobal("SpeechRecognition", class { start() {} stop() {} });
    guardarAjustesControl({ capas: { planificador: "local" } });
    render(<CompaneroCaja estado={estado({})} controlador={c} />);
    fireEvent.click(screen.getByRole("button", { name: "Mantén para hablar" }));
    expect(screen.getByTestId("que-se-envia").textContent).toContain("tu voz → el servicio de voz del navegador");
  });
});
