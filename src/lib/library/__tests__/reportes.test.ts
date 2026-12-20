import { describe, it, expect } from "vitest";
import {
  ARCHIVO_COLA_OS,
  MAX_CAMPO_REPORTE,
  destinoDeReporte,
  tacharSensibles,
  validarReporte,
} from "../reportes";

const base = {
  paqueteId: "starseed-os",
  version: "2026.12.18",
  tipo: "fallo",
  plataforma: "macOS",
  descripcion: "Se cierra al abrir la Biblioteca",
};

describe("validarReporte", () => {
  it("acepta un reporte mínimo", () => {
    const r = validarReporte(base);
    expect(r.ok).toBe(true);
  });
  it("rechaza tipo inválido y campos obligatorios vacíos", () => {
    const r = validarReporte({ ...base, tipo: "otro", descripcion: " " });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.length).toBeGreaterThanOrEqual(2);
  });
  it("recorta cada campo a 10 KB", () => {
    const r = validarReporte({ ...base, descripcion: "a".repeat(MAX_CAMPO_REPORTE + 500) });
    expect(r.ok && r.reporte.descripcion.length).toBe(MAX_CAMPO_REPORTE);
  });
  it("descarta los registros si no se aceptó", () => {
    const sin = validarReporte({ ...base, registros: "log" });
    expect(sin.ok && sin.reporte.registros).toBeUndefined();
    const con = validarReporte({ ...base, registros: "log", aceptaRegistros: true });
    expect(con.ok && con.reporte.registros).toBe("log");
  });
  it("tacha claves y correos en los registros", () => {
    const clave = ["sk", "abcdefghijklmnopqrstuvwxyz123456"].join("-");
    const r = validarReporte({
      ...base,
      aceptaRegistros: true,
      registros: `error con ${clave} de ana@correo.org`,
    });
    expect(r.ok && r.reporte.registros).not.toContain(clave);
    expect(r.ok && r.reporte.registros).not.toContain("ana@correo.org");
  });
});

describe("tacharSensibles", () => {
  it("tacha pares NOMBRE_KEY=valor y Bearer", () => {
    const t = tacharSensibles("MI_API_KEY=valorprueba123 y Authorization: Bearer abcdefghijklmnop1234");
    expect(t).not.toContain("valorprueba123");
    expect(t).not.toContain("abcdefghijklmnop1234");
  });
});

describe("destinoDeReporte", () => {
  it("StarSeed OS va a la cola de la dirección y avisa", () => {
    const d = destinoDeReporte("starseed-os", []);
    expect(d).toEqual({ via: "cola-os", archivo: ARCHIVO_COLA_OS, avisarDirector: true });
  });
  it("otro paquete va a los mantenedores de su manifiesto", () => {
    const d = destinoDeReporte("otro", [" a@x.org ", ""]);
    expect(d).toEqual({ via: "mantenedores", mantenedores: ["a@x.org"] });
  });
  it("sin mantenedores no se inventa destino", () => {
    expect(destinoDeReporte("otro", []).via).toBe("sin-destino");
  });
});
