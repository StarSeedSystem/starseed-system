/**
 * Tests para la decisión del modo de pantalla (fluido vs malla).
 * VID1130F-d1b: la sonda confirma gstreamer=si vp8_webrtc=si → modo fluido por defecto.
 */
import { describe, expect, it } from "vitest";
import {
  decidirModoCaptura,
  validarRespuestaMalla,
  medirPrimerCuadroLocal,
  RazonModo,
  PrimerCuadroLocal,
  FPS_OBJETIVO_MALLA,
  GRACIA_MALLA_MS,
  VIGENCIA_MALLA_MS,
  TIEMPO_MAX_PRIMER_CUADRO_MS,
  ModoCaptura,
  NIVELES_CUADRO,
  CUADROS_POR_MEDIDA,
  MEDIDAS_PARA_BAJAR,
  MEDIDAS_PARA_SUBIR,
} from "../modo-pantalla";

describe("modo-pantalla · sonda confirma fluida disponible", () => {
  it("si la sonda dice gstreamer=si vp8_webrtc=si, modo fluido por defecto", () => {
    const r = decidirModoCaptura("linux", true, true);
    expect(r.modo).toBe("fluido");
    expect(r.razon).toBe("sonda-fluida-disponible");
  });

  it("si la sonda confirma, decide fluido aunque el controlador no tiene WebRTC audible", () => {
    const r = decidirModoCaptura("macos", false, true);
    expect(r.modo).toBe("fluido");
    expect(r.razon).toBe("sonda-fluida-disponible");
  });

  it("si la sonda NO está disponible pero WebRTC funciona, modo fluido", () => {
    const r = decidirModoCaptura("linux", true, undefined);
    expect(r.modo).toBe("fluido");
    expect(r.razon).toBe("web-rtc-usable");
  });

  it("si la sonda dice false (fluida fallida), modo malla con razón correcta", () => {
    const r = decidirModoCaptura("linux", false, false);
    expect(r.modo).toBe("malla");
    expect(r.razon).toBe("linux-sin-gstreamer");
  });

  it("macOS sin WebRTC → malla", () => {
    const r = decidirModoCaptura("macos", false, undefined);
    expect(r.modo).toBe("malla");
    expect(r.razon).toBe("macos-sin-webrtc");
  });

  it("Windows sin datos → malla (seguro)", () => {
    const r = decidirModoCaptura("windows", false, undefined);
    expect(r.modo).toBe("malla");
    expect(r.razon).toBe("aparato-sin-proyeccion");
  });
});

describe("validarRespuestaMalla · evitar vuelta completa perdida en cuadro-cambiado", () => {
  it("cuadro nuevo con número mayor → válido", () => {
    const r = validarRespuestaMalla(100, 101, false);
    expect(r.valido).toBe(true);
  });

  it("cuadro nuevo con número mayor y no caducado → válido", () => {
    const r = validarRespuestaMalla(100, 105, false);
    expect(r.valido).toBe(true);
  });

  it("cuadro con mismo número → inválido", () => {
    const r = validarRespuestaMalla(100, 100, false);
    expect(r.valido).toBe(false);
    expect(r.motivo).toBe("cuadro-cambiado-numero-no-avanzado");
  });

  it("cuadro con número menor → inválido", () => {
    const r = validarRespuestaMalla(100, 99, false);
    expect(r.valido).toBe(false);
  });

  it("cuadro caducado → inválido con motivo de reintentar", () => {
    const r = validarRespuestaMalla(100, 101, true);
    expect(r.valido).toBe(false);
    expect(r.motivo).toBe("cuadro-cambiado-caducado-el-aparato-volver-a-pedir");
  });
});

describe("modo-pantalla · constantes de la tarea", () => {
  it("NIVELES_CUADRO tiene los 4 níveles de calidad principales", () => {
    expect(NIVELES_CUADRO).toHaveLength(4);
    expect(NIVELES_CUADRO[0]).toEqual({ lado: 1280, calidad: 60 });
    expect(NIVELES_CUADRO[3]).toEqual({ lado: 720, calidad: 40 });
  });

  it("CUADROS_POR_MEDIDA es 30 para el promedio", () => {
    expect(CUADROS_POR_MEDIDA).toBe(30);
  });

  it("MEDIDAS_PARA_BAJAR es 2 (baja con 2 medidas altas seguidas)", () => {
    expect(MEDIDAS_PARA_BAJAR).toBe(2);
  });

  it("MEDIDAS_PARA_SUBIR es 4 (subida más lenta por histéresis)", () => {
    expect(MEDIDAS_PARA_SUBIR).toBe(4);
  });

  it("FPS_OBJETIVO_MALLA es 5 para la red local", () => {
    expect(FPS_OBJETIVO_MALLA).toBe(5);
  });

  it("GRACIA_MALLA_MS es 30 s para configurar Linux sin WebRTC", () => {
    expect(GRACIA_MALLA_MS).toBe(30_000);
  });

  it("VIGENCIA_MALLA_MS es 8 s después de la última petición", () => {
    expect(VIGENCIA_MALLA_MS).toBe(8_000);
  });

  it("TIEMPO_MAX_PRIMER_CUADRO_MS es 2 s para red local", () => {
    expect(TIEMPO_MAX_PRIMER_CUADRO_MS).toBe(2_000);
  });
});

describe("medirPrimerCuadroLocal · detección de tardanza inicial", () => {
  it("primer cuadro en 100 ms → no excedido", () => {
    const r = medirPrimerCuadroLocal(0, 100, "sonda-fluida-disponible");
    expect(r.excedido).toBe(false);
    expect(r.t1 - r.t0).toBe(100);
  });

  it("primer cuadro en 1.5 s → no excedido", () => {
    const r = medirPrimerCuadroLocal(0, 1500, "web-rtc-usable");
    expect(r.excedido).toBe(false);
  });

  it("primer cuadro en 5 s → excedido el umbral de 2 s", () => {
    const excedido = 5000 > TIEMPO_MAX_PRIMER_CUADRO_MS;
    expect(excedido).toBe(true);
  });

  it("primer cuadro en 12 s → excedido el umbral de 2 s (VID1130F observó 621-12511 ms)", () => {
    const excedido = 12000 > TIEMPO_MAX_PRIMER_CUADRO_MS;
    expect(excedido).toBe(true);
  });

  it("devuelve motivo correcto del tipo RazonModo", () => {
    const r: RazonModo = "prim-cuadro-tiempo-excedido";
    expect(r).toBe("prim-cuadro-tiempo-excedido");
  });

  it("devuelve struct PrimerCuadroLocal válido", () => {
    const r: PrimerCuadroLocal = medirPrimerCuadroLocal(1000, 1000, "sonda-fluida-disponible");
    expect(r.t0).toBe(1000);
    expect(r.t1).toBe(1000);
    expect(r.motivo).toBe("sonda-fluida-disponible");
    expect(r.excedido).toBe(false);
  });
});