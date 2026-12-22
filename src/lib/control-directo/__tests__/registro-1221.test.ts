/**
 * FRE1221A · Registro de sesión: esquema de eventos JSONL y lector validado (FF-TAR-12..19, FF-VOZ-36).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, it, expect } from "vitest";
import { leerRegistro, registroDeEventos } from "../registro";
import { ControladorControlUI } from "../control-ui";
import type { ControlDirecto } from "../crear-control";
import { ajustesPorDefecto } from "../perfil";
import { SesionControl, crearPlanificadorFalso, type LineaPlan } from "../sesion";

const linea = (extra: Partial<LineaPlan> = {}): LineaPlan => ({
  turno: 1, indice: 1, linea: 'type "hola mundo"', origen: "planificador", veredicto: "permitir", ejecutada: true, simulada: false, ...extra,
});
const RELOJES = { observacion: null, transporte: null, inferencia: null, envio: 4, respuesta: null, retorno: null, linea: null, total: null };

describe("registro de sesión", () => {
  it("una sesión de 2 turnos deja session, turn×2, line×N y run_done en orden, sin el texto", async () => {
    let tokens = () => 0;
    const registro = registroDeEventos({ tokens: () => tokens(), usdPorMillon: 2 });
    const sesion = new SesionControl({
      planificador: crearPlanificadorFalso([['type "hola mundo"'], ['done "listo secreto"']]),
      decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false }),
      compuerta: async () => ({ ejecutar: false, modo: "ensayo", requiereConfirmacion: false, veredicto: "permitir" }),
      modo: "ensayo",
      nivelDestino: "controlar",
      alEvento: registro.alEvento,
    });
    tokens = () => sesion.resultado.tokens;
    await sesion.iniciar("escribe mi secreto en la nota");
    const eventos = leerRegistro(registro.texto());
    expect(eventos.map((e) => e.ev)).toEqual(["session", "turn", "line", "turn", "line", "run_done"]);
    expect(eventos[2]).toMatchObject({ verbo: "type", largo: 10, veredicto: "permitir", simulada: true });
    expect(registro.texto()).not.toMatch(/hola|secreto|nota/);
    const fin = eventos[5];
    expect(fin.ev === "run_done" && fin.tokens).toBeGreaterThan(0);
    expect(fin.ev === "run_done" && fin.costeUsd).toBeCloseTo((sesion.resultado.tokens * 2) / 1_000_000, 10);
  });

  it("no guarda campos, palabras sueltas ni motivos; sin tokens el coste es null", () => {
    const r = registroDeEventos();
    r.alEvento({ tipo: "linea", linea: linea({ linea: 'type #3 "clave"', motivo: "motivo-privado", codigo: "stale_target" }) });
    r.alEvento({ tipo: "linea", linea: linea({ indice: 2, linea: "contraseña123 ya", veredicto: "rechazada" }) });
    r.alEvento({ tipo: "final", final: "done", mensaje: "mensaje-privado" });
    expect(r.texto()).not.toMatch(/clave|privado|contraseña/);
    const ev = leerRegistro(r.texto());
    expect(ev[1]).toMatchObject({ verbo: "type", largo: 5, codigo: "stale_target" });
    expect(ev[2]).toMatchObject({ verbo: "otro" });
    expect(ev[3]).toMatchObject({ ev: "run_done", tokens: null, costeUsd: null });
  });

  it("los relojes nulos se escriben como null y los que llegan tarde salen en timing", () => {
    const r = registroDeEventos();
    const l = linea({ relojes: RELOJES });
    r.alEvento({ tipo: "linea", linea: l });
    expect(r.lineas[1]).toContain('"respuesta":null');
    l.relojes = { ...RELOJES, respuesta: 30, retorno: 5 };
    r.alEvento({ tipo: "final", final: "done", mensaje: "" });
    const ev = leerRegistro(r.texto());
    expect(ev.map((e) => e.ev)).toEqual(["session", "line", "timing", "run_done"]);
    expect(ev[2]).toMatchObject({ indice: 1, relojes: { respuesta: 30, retorno: 5, observacion: null } });
  });

  it("una petición nueva abre otra sesión; reanudar la misma no", () => {
    const r = registroDeEventos();
    const turno = (n: number) => r.alEvento({ tipo: "turno", turno: n });
    const fin = (final: "paused" | "done") => r.alEvento({ tipo: "final", final, mensaje: "" });
    turno(1); fin("paused"); turno(2); fin("done"); turno(1); fin("paused"); turno(1);
    expect(leerRegistro(r.texto()).filter((e) => e.ev === "session")).toHaveLength(3);
  });

  it("la sesión del orbe queda en el registro; con «guardar historial» apagado, no", async () => {
    const pedirCon = async (guardar: boolean) => {
      const ajustes = ajustesPorDefecto();
      ajustes.historial.guardar = guardar;
      const ui = new ControladorControlUI({
        leerAjustes: () => ajustes,
        guardarAjustes: () => ajustes,
        objetivo: () => null,
        crear: (o) =>
          ({
            resultado: { tokens: 7 },
            ejecutar: async () => {
              o.alEvento?.({ tipo: "turno", turno: 1 });
              o.alEvento?.({ tipo: "final", final: "done", mensaje: "" });
              return { final: "done", mensaje: "", plan: [], dicho: [] };
            },
          }) as unknown as ControlDirecto,
      });
      await ui.pedir("pulsa Enviar");
      return leerRegistro(ui.registro.texto());
    };
    const eventos = await pedirCon(true);
    expect(eventos.map((e) => e.ev)).toEqual(["session", "turn", "run_done"]);
    expect(eventos[2]).toMatchObject({ tokens: 7, costeUsd: null });
    expect(await pedirCon(false)).toEqual([]);
  });

  it("leerRegistro acepta BOM, ignora basura y la última línea cortada, quita campos desconocidos y no lanza", () => {
    const buena = JSON.stringify({ ev: "turn", t: 1, sesion: "s", turno: 1 });
    const extra = JSON.stringify({ ev: "turn", t: 2, sesion: "s", turno: 2, texto: "x" });
    const texto = `﻿${buena}\r\n\nnull\n{"ev":"otro","t":1,"sesion":"s"}\n{"ev":"turn","t":1,"sesion":"s"}\n${extra}\n{"ev":"turn","t":3`;
    expect(leerRegistro(texto)).toEqual([JSON.parse(buena), { ev: "turn", t: 2, sesion: "s", turno: 2 }]);
    expect(leerRegistro(undefined as unknown as string)).toEqual([]);
  });
});
