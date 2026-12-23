import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { normalizarEmitir, telefonoPara, vistaEmitir, type EstadoEmitir } from "../emitir";

const TELEFONO = "AA:BB:CC:DD:EE:01";
const nodo = (activo: boolean, d: Record<string, unknown> = {}): EstadoEmitir =>
  normalizarEmitir({ activo, antena: true, detalle: { faltan: [], bluetooth: true, telefono: null, usa_telefono: false, al_dia: true, modo: "libre", motivo: "", sirve_telefono: false, ...d } })!;

describe("INT1222-V · emitir el Wi-Fi gratis desde la app de un nodo", () => {
  it("la web, otro sistema o una app anterior no inventan un estado", () => {
    for (const x of [null, undefined, {}, { ok: true }, { activo: "si" }]) expect(normalizarEmitir(x)).toBeNull();
    expect(normalizarEmitir({ activo: false, antena: true })).toEqual({ activo: false, antena: true, detalle: null });
  });
  it("con antena libre solo hay que encenderlo, y dice qué va a instalar", () => {
    const v = vistaEmitir(nodo(false, { faltan: ["hostapd", "nft"] }));
    expect(v).toMatchObject({ vincular: false, actualizar: false });
    expect(v.pasos).toEqual(["Al encenderlo se instala lo que falta: hostapd, nft."]);
  });
  it("sin cable ni antena libre ofrece vincular un teléfono, y con uno vinculado dice cómo dejarlo", () => {
    const sin = { modo: "esperar", motivo: "Su única antena trae el internet.", sirve_telefono: true };
    expect(vistaEmitir(nodo(false, sin))).toMatchObject({ vincular: true, pasos: [sin.motivo, expect.stringContaining("por Bluetooth")] });
    const con = vistaEmitir(nodo(false, { ...sin, telefono: TELEFONO }));
    expect(con.vincular).toBe(false);
    expect(con.pasos[1]).toContain("«Anclaje de Bluetooth»");
    expect(vistaEmitir(nodo(false, { ...sin, bluetooth: false })).vincular).toBe(false);
  });
  it("encendido sin poder emitir no dice que emite", () => {
    expect(vistaEmitir(nodo(true)).resumen).toContain("puede entrar");
    expect(vistaEmitir(nodo(true, { modo: "datos" })).resumen).toBe("Encendido, a la espera.");
    expect(vistaEmitir(nodo(true, { al_dia: false })).actualizar).toBe(true);
    expect(vistaEmitir(nodo(false, { al_dia: false })).actualizar).toBe(false);
  });
  it("solo usa el teléfono si el nodo lo necesita o ya lo usaba", () => {
    expect(telefonoPara(nodo(false, { telefono: TELEFONO }).detalle)).toBeUndefined();
    expect(telefonoPara(nodo(false, { telefono: TELEFONO, sirve_telefono: true }).detalle)).toBe(TELEFONO);
    expect(telefonoPara(nodo(true, { telefono: TELEFONO, usa_telefono: true }).detalle)).toBe(TELEFONO);
    expect(telefonoPara(null)).toBeUndefined();
  });
  // El guion es para nodos Linux: en otro sistema no hay ni `ip` ni `/sys`.
  it.runIf(process.platform === "linux")("lo que dice el guion trae todos los datos que lee la app", () => {
    const salida = execFileSync("bash", ["deploy/internet-gratuito/nodo-linux.sh", "--datos"], { encoding: "utf8" });
    const claves = salida.trim().split("\n").map((l) => l.split("=")[0]);
    expect(claves).toEqual(["faltan", "bluetooth", "telefono", "usa_telefono", "al_dia", "encendido", "plan"]);
    expect(salida).toMatch(/^plan=[a-z]+\|[^|]*\|[^|]*\|/m);
  }, 20_000);
});
