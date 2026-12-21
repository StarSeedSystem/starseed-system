// @vitest-environment jsdom
/**
 * FF-CFG-22, FF-APP-31..32, FF-APP-51, FF-APP-54..59, FF-APP-60..70, FF-EJE-19..20
 * Ajustes del control directo: grupos de voz, atajos y entrada.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AjustesControlDirecto,
  CLAVE_AJUSTES_CONTROL,
  VERSION_AJUSTES_CONTROL,
  ajustesPorDefecto,
  exportarPerfilControl,
  importarPerfilControl,
  normalizarAjustesControl,
} from "../perfil";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("ajustes · voz", () => {
  it("valores por defecto correctos", () => {
    const a = ajustesPorDefecto();
    expect(a.voz).toBeDefined();
    expect(a.voz!.pulsarParaHablar).toBe(true);
    expect(a.voz!.idioma).toBe("es");
    expect(a.voz!.soloLocal).toBe(true);
    expect(a.voz!.hablarRespuestas).toBe(false);
    expect(a.voz!.motorVoz).toBeNull();
  });

  it("normaliza velocidad de voz al rango 0.5–2 y lenguaje desconocido a «es»", () => {
    // Test 2: FF-CFG-22
    const a = normalizarAjustesControl({ voz: { velocidadVoz: 9, idioma: "xx" } });
    expect(a.voz!.velocidadVoz).toBe(2);
    expect(a.voz!.idioma).toBe("es");
  });
});

describe("ajustes · atajos", () => {
  it("atajos por defecto como Freefall adaptado a StarSeed", () => {
    const a = ajustesPorDefecto();
    expect(a.atajos).toBeDefined();
    expect(a.atajos!.hablar).toBe("say");
    expect(a.atajos!.abrir).toBe("open");
    expect(a.atajos!.pararTodo).toBe("esc esc");
  });

  it("un atajo inválido se rechaza y queda el de fábrica", () => {
    const a = normalizarAjustesControl({ atajos: { hablar: "cmd+" as any, abrir: "esc esc" as any } });
    expect(a.atajos!.hablar).toBe("say");
    expect(a.atajos!.abrir).toBe("open");
  });
});

describe("ajustes · entrada", () => {
  it("tolerancia estándar por defecto", () => {
    const a = ajustesPorDefecto();
    expect(a.entrada).toBeDefined();
    expect(a.entrada!.tolerancia).toBe("estandar");
  });
});

describe("perfiles · importación sin nuevos grupos", () => {
  it("lee JSON de versión anterior y aplica valores por defecto nuevos", () => {
    // Test 1: leer versión anterior sin voz/atajos/entrada
    const viejo = {
      version: VERSION_AJUSTES_CONTROL,
      modo: "guia",
      primerUso: "elegido",
      conductorPermitido: false,
      orbe: { pulsar: "control-directo", mantener: "menu-astraura" },
      confirmaciones: {
        "esta-neurona": true,
        "neurona-cuenta": true,
        "nodo-privado": true,
        "nodo-publico": true,
        "servidor-privado": true,
        "servidor-publico": true,
      },
      cuentaAtras: 5,
      capas: { reflejo: "local", decisor: "local", anclaje: "local", planificador: "starseed" },
      umbralDecisor: 0.6,
      limites: { turnos: 6, segundos: 120 },
      destinos: {
        "esta-neurona": "controlar",
        "neurona-cuenta": "controlar",
        "nodo-privado": "ver",
        "nodo-publico": "ninguno",
        "servidor-privado": "ver",
        "servidor-publico": "ninguno",
      },
      transporte: "auto",
      companero: { mostrar: true, velocidad: "normal" },
      consentimiento: { receptores: [], aceptadoEn: null },
    };
    const a = normalizarAjustesControl(viejo);
    expect(a.voz).toBeDefined();
    expect(a.voz?.pulsarParaHablar).toBe(true);
    expect(a.voz?.idioma).toBe("es");
    expect(a.voz?.soloLocal).toBe(true);
    expect(a.voz?.hablarRespuestas).toBe(false);
    expect(a.voz?.motorVoz).toBeNull();
    expect(a.atajos).toBeDefined();
    expect(a.atajos?.hablar).toBe("say");
    expect(a.entrada?.tolerancia).toBe("estandar");
  });
});

describe("perfiles · exportar/importar", () => {
  it("exportar → importar conserva los grupos voz, atajos, entrada", () => {
    const a = {
      ...ajustesPorDefecto(),
      modo: "guia",
      voz: { pulsarParaHablar: false, idioma: "en", soloLocal: false, hablarRespuestas: true, motorVoz: "kokoro", velocidadVoz: 1.5 } as any,
      atajos: { hablar: "cmd+h", abrir: "cmd+o", pararTodo: "esc esc", paradaExtra: "cmd+y", confirmar: "enter", cancelar: "esc" } as any,
      entrada: { tolerancia: "estandar", velocidad: "rapida" } as any,
    } as AjustesControlDirecto;
    const texto = exportarPerfilControl(a, "Test", "2026-12-21T00:00:00.000Z");
    const r = importarPerfilControl(texto, ajustesPorDefecto());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ajustes.voz).toEqual(a.voz);
    expect(r.ajustes.atajos).toEqual(a.atajos);
    expect(r.ajustes.entrada).toEqual(a.entrada);
  });

  it("importar no toca consentimiento", () => {
    // Test 4: FF-APP-54..59
    const base = ajustesPorDefecto();
    const texto = exportarPerfilControl({ ...base, voz: { pulsarParaHablar: false, idioma: "en", soloLocal: false, hablarRespuestas: true, motorVoz: "kokoro", velocidadVoz: 1.5 } as any }, "Test");
    const r = importarPerfilControl(texto, base);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ajustes.consentimiento).toEqual(base.consentimiento);
  });
});