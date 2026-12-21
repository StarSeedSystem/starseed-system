// @vitest-environment jsdom
/**
 * FOR1221A · Ajustes del control directo y perfiles (FFS1221-22)
 * Persistencia, migración con número de versión, modo efectivo, «qué sale de este aparato»
 * y perfiles de control que no pueden bajar la seguridad.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLAVE_AJUSTES_CONTROL,
  EVENTO_AJUSTES_CONTROL,
  VERSION_AJUSTES_CONTROL,
  aceptarReceptores,
  ajustesPorDefecto,
  exportarPerfilControl,
  fuentesPlanPermitidas,
  guardarAjustesControl,
  importarPerfilControl,
  leerAjustesControl,
  modoEfectivo,
  motoresDecisorPermitidos,
  normalizarAjustesControl,
  receptoresSinConsentimiento,
} from "../perfil";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("ajustes por defecto", () => {
  it("empiezan seguros: ensayo, primer uso pendiente, sin conducir, todo pregunta, reflejo local", () => {
    const a = ajustesPorDefecto();
    expect(a.version).toBe(VERSION_AJUSTES_CONTROL);
    expect(a.modo).toBe("ensayo");
    expect(a.primerUso).toBe("pendiente");
    expect(a.conducirPermitido).toBe(false);
    expect(Object.values(a.confirmaciones).every(Boolean)).toBe(true);
    expect(a.capas.reflejo).toBe("local");
    expect(a.orbe).toEqual({ pulsar: "control-directo", mantener: "menu-astraura" });
    expect(a.destinos["nodo-publico"]).toBe("ninguno");
    expect(a.destinos["servidor-publico"]).toBe("ninguno");
    // Sin claves: nada en los ajustes tiene forma de secreto.
    expect(JSON.stringify(a)).not.toMatch(/key|token|secret|clave/i);
  });
});

describe("persistencia y migración", () => {
  it("guardar y leer conserva lo elegido y avisa con su evento", () => {
    const oir = vi.fn();
    window.addEventListener(EVENTO_AJUSTES_CONTROL, oir);
    guardarAjustesControl({ modo: "guia", orbe: { pulsar: "voz" }, limites: { turnos: 9 } });
    window.removeEventListener(EVENTO_AJUSTES_CONTROL, oir);
    expect(oir).toHaveBeenCalled();
    const a = leerAjustesControl();
    expect(a.modo).toBe("guia");
    expect(a.orbe.pulsar).toBe("voz");
    expect(a.orbe.mantener).toBe("menu-astraura");
    expect(a.limites.turnos).toBe(9);
  });

  it("un guardado sin versión se migra: conserva lo elegido, rellena lo nuevo y se reescribe con la versión", () => {
    localStorage.setItem(CLAVE_AJUSTES_CONTROL, JSON.stringify({ modo: "fondo", umbralDecisor: 0.4, capas: { reflejo: "pago", planificador: "externo" } }));
    const a = leerAjustesControl();
    expect(a.modo).toBe("fondo");
    expect(a.umbralDecisor).toBe(0.4);
    expect(a.capas.reflejo).toBe("local"); // el reflejo nunca sale del aparato
    expect(a.capas.planificador).toBe("externo");
    expect(a.cuentaAtras).toBe(ajustesPorDefecto().cuentaAtras);
    const guardado = JSON.parse(localStorage.getItem(CLAVE_AJUSTES_CONTROL)!);
    expect(guardado.version).toBe(VERSION_AJUSTES_CONTROL);
    expect(guardado.companero).toEqual(ajustesPorDefecto().companero);
  });

  it("JSON roto o valores fuera de rango no rompen nada", () => {
    localStorage.setItem(CLAVE_AJUSTES_CONTROL, "{roto");
    expect(leerAjustesControl()).toEqual(ajustesPorDefecto());
    const n = normalizarAjustesControl({ cuentaAtras: 99, umbralDecisor: 5, limites: { turnos: -3 }, modo: "conducir" });
    expect(n.cuentaAtras).toBe(10);
    expect(n.umbralDecisor).toBe(0.95);
    expect(n.limites.turnos).toBe(1);
    expect(n.modo).toBe("fondo"); // conducir sin permiso pasa a segundo plano
  });
});

describe("modo efectivo", () => {
  it("el primer uso siempre ensaya; conducir sin permiso es segundo plano; una demo nunca actúa", () => {
    const a = ajustesPorDefecto();
    expect(modoEfectivo({ ...a, modo: "guia" })).toBe("ensayo");
    const elegido = { ...a, primerUso: "elegido" as const };
    expect(modoEfectivo({ ...elegido, modo: "guia" })).toBe("guia");
    expect(modoEfectivo(elegido, { pedido: "conducir" })).toBe("fondo");
    expect(modoEfectivo({ ...elegido, conducirPermitido: true }, { pedido: "conducir" })).toBe("conducir");
    expect(modoEfectivo({ ...elegido, conducirPermitido: true }, { pedido: "conducir", demo: true })).toBe("ensayo");
    expect(modoEfectivo(elegido, { pedido: "fondo", demo: true })).toBe("ensayo");
  });
});

describe("política por capa y qué sale del aparato", () => {
  it("local solo usa lo local; pago lo permite todo", () => {
    expect(fuentesPlanPermitidas("local")).toEqual(["local"]);
    expect(fuentesPlanPermitidas("starseed")).not.toContain("externo-gratis");
    expect(fuentesPlanPermitidas("pago")).toContain("externo-pago");
    expect(motoresDecisorPermitidos("local")).not.toContain("needle-nube");
    expect(motoresDecisorPermitidos("starseed")).toContain("needle-nube");
  });

  it("los receptores externos piden consentimiento una vez; uno nuevo vuelve a preguntar", () => {
    const base = ajustesPorDefecto();
    expect(receptoresSinConsentimiento(base)).toEqual([]);
    const ext = { ...base, capas: { ...base.capas, planificador: "externo" as const } };
    expect(receptoresSinConsentimiento(ext).map((r) => r.id)).toEqual(["externos-gratis"]);
    const aceptado = aceptarReceptores(ext, "2026-12-21T00:00:00.000Z");
    expect(receptoresSinConsentimiento(aceptado)).toEqual([]);
    expect(aceptado.consentimiento.aceptadoEn).toBe("2026-12-21T00:00:00.000Z");
    const pago = { ...aceptado, capas: { ...aceptado.capas, planificador: "pago" as const } };
    expect(receptoresSinConsentimiento(pago).map((r) => r.id)).toEqual(["externos-pago"]);
  });
});

describe("perfiles de control", () => {
  it("exportar no lleva consentimiento, fase del primer uso ni claves", () => {
    const a = aceptarReceptores({ ...ajustesPorDefecto(), capas: { ...ajustesPorDefecto().capas, planificador: "externo" } });
    const texto = exportarPerfilControl(a, "Oficina", "2026-12-21T00:00:00.000Z");
    const p = JSON.parse(texto);
    expect(p.tipo).toBe("starseed.perfil-control");
    expect(p.nombre).toBe("Oficina");
    expect(p.ajustes.consentimiento).toBeUndefined();
    expect(p.ajustes.primerUso).toBeUndefined();
    expect(texto).not.toMatch(/apiKey|token|secret/i);
  });

  it("ida y vuelta entre iguales no cambia nada ni retiene nada", () => {
    const a = { ...ajustesPorDefecto(), modo: "guia" as const, limites: { turnos: 12, segundos: 300 } };
    const r = importarPerfilControl(exportarPerfilControl(a, "x"), a);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.retenidos).toEqual([]);
    expect(r.ajustes.limites).toEqual({ turnos: 12, segundos: 300 });
    expect(r.ajustes.modo).toBe("guia");
  });

  it("rechaza JSON roto, otro tipo y versiones más nuevas", () => {
    const a = ajustesPorDefecto();
    expect(importarPerfilControl("{", a).ok).toBe(false);
    expect(importarPerfilControl(JSON.stringify({ tipo: "otra-cosa", version: 1, ajustes: {} }), a).ok).toBe(false);
    expect(importarPerfilControl(JSON.stringify({ tipo: "starseed.perfil-control", version: 99, ajustes: {} }), a).ok).toBe(false);
  });

  it("un perfil que intenta apagar la confirmación de cerrar o salir se rechaza entero", () => {
    const a = ajustesPorDefecto();
    const malo = JSON.parse(exportarPerfilControl(a, "malo"));
    malo.ajustes.confirmarCierres = false;
    const r = importarPerfilControl(JSON.stringify(malo), a);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toMatch(/cerrar o salir/);
  });

  it("de cada ajuste de seguridad se queda el más seguro y dice cuáles retuvo", () => {
    const a = ajustesPorDefecto();
    const p = JSON.parse(exportarPerfilControl(a, "laxo"));
    p.ajustes.confirmaciones["esta-neurona"] = false;
    p.ajustes.conducirPermitido = true;
    p.ajustes.modo = "conducir";
    p.ajustes.capas.decisor = "pago";
    p.ajustes.umbralDecisor = 0.9;
    p.ajustes.cuentaAtras = 2;
    p.ajustes.destinos["esta-neurona"] = "administrar";
    p.ajustes.limites = { turnos: 20, segundos: 600 };
    const r = importarPerfilControl(JSON.stringify(p), a);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ajustes.confirmaciones["esta-neurona"]).toBe(true);
    expect(r.ajustes.conducirPermitido).toBe(false);
    expect(r.ajustes.modo).toBe("fondo");
    expect(r.ajustes.capas.decisor).toBe("local");
    expect(r.ajustes.umbralDecisor).toBe(a.umbralDecisor);
    expect(r.ajustes.cuentaAtras).toBe(a.cuentaAtras);
    expect(r.ajustes.destinos["esta-neurona"]).toBe(a.destinos["esta-neurona"]);
    // Lo que no es de seguridad sí se toma del perfil.
    expect(r.ajustes.limites).toEqual({ turnos: 20, segundos: 600 });
    expect(r.retenidos).toEqual(expect.arrayContaining(["permitir conducir", "umbral del decisor", "cuenta atrás"]));
    expect(r.retenidos.some((x) => x.startsWith("confirmaciones"))).toBe(true);
    expect(r.retenidos.some((x) => x.startsWith("permiso"))).toBe(true);
    expect(r.retenidos.some((x) => x.startsWith("salida"))).toBe(true);
  });
});
