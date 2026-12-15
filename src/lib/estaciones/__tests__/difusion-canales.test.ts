import { describe, it, expect } from "vitest";
import {
  BANDAS,
  canalDeFrecuencia,
  frecuenciaDeCanal,
  bandaDeFrecuencia,
  canalesEnRango,
  etiquetaFrecuencia,
} from "../difusion-canales";

describe("BANDAS: tabla de bandas", () => {
  it("FM: 87_500–108_000 paso 100 ancho 200", () => {
    const fm = BANDAS.fm;
    expect(fm.desdeKhz).toBe(87_500);
    expect(fm.hastaKhz).toBe(108_000);
    expect(fm.pasoKhz).toBe(100);
    expect(fm.anchoKhz).toBe(200);
    expect(fm.nombre).toBe("FM");
  });

  it("AM: 530–1700 paso 10 ancho 10", () => {
    const am = BANDAS.am;
    expect(am.desdeKhz).toBe(530);
    expect(am.hastaKhz).toBe(1_700);
    expect(am.pasoKhz).toBe(10);
    expect(am.anchoKhz).toBe(10);
    expect(am.nombre).toBe("AM");
  });

  it("TV VHF bajo: 54_000–88_000 paso 6000 ancho 6000", () => {
    const vhfBajo = BANDAS["tv-vhf-bajo"];
    expect(vhfBajo.desdeKhz).toBe(54_000);
    expect(vhfBajo.hastaKhz).toBe(88_000);
    expect(vhfBajo.pasoKhz).toBe(6_000);
    expect(vhfBajo.anchoKhz).toBe(6_000);
    expect(vhfBajo.nombre).toBe("TV VHF bajo");
  });

  it("TV VHF alto: 174_000–216_000 paso 6000 ancho 6000", () => {
    const vhfAlto = BANDAS["tv-vhf-alto"];
    expect(vhfAlto.desdeKhz).toBe(174_000);
    expect(vhfAlto.hastaKhz).toBe(216_000);
    expect(vhfAlto.pasoKhz).toBe(6_000);
    expect(vhfAlto.anchoKhz).toBe(6_000);
    expect(vhfAlto.nombre).toBe("TV VHF alto");
  });

  it("TV UHF: 470_000–608_000 paso 6000 ancho 6000", () => {
    const uhf = BANDAS["tv-uhf"];
    expect(uhf.desdeKhz).toBe(470_000);
    expect(uhf.hastaKhz).toBe(608_000);
    expect(uhf.pasoKhz).toBe(6_000);
    expect(uhf.anchoKhz).toBe(6_000);
    expect(uhf.nombre).toBe("TV UHF");
  });
});

describe("canalDeFrecuencia", () => {
  it("FM 98100 kHz → canal con etiqueta «98,1 MHz»", () => {
    const result = canalDeFrecuencia("fm", 98_100);
    expect(result).not.toBeNull();
    expect(result!.etiqueta).toBe("98,1 MHz");
  });

  it("FM 87000 kHz → null (fuera de banda)", () => {
    expect(canalDeFrecuencia("fm", 87_000)).toBeNull();
  });

  it("AM 1010 kHz → canal válido", () => {
    const result = canalDeFrecuencia("am", 1_010);
    expect(result).not.toBeNull();
    expect(result!.etiqueta).toBe("1010 kHz");
  });

  it("AM 1015 kHz → redondea a 1020 kHz (Math.round mitad al alza)", () => {
    const result = canalDeFrecuencia("am", 1_015);
    expect(result).not.toBeNull();
    expect(result!.centroKhz).toBe(1_020);
    expect(result!.etiqueta).toBe("1020 kHz");
  });

  it("TV canal 2 = 54–60 MHz centro 57000", () => {
    const result = canalDeFrecuencia("tv-vhf-bajo", 57_000);
    expect(result).not.toBeNull();
    expect(result!.canal).toBe(2);
    expect(result!.centroKhz).toBe(57_000);
    expect(result!.etiqueta).toBe("Canal 2");
  });

  it("TV canal 7 = 174–180 MHz centro 177000", () => {
    const result = canalDeFrecuencia("tv-vhf-alto", 177_000);
    expect(result).not.toBeNull();
    expect(result!.canal).toBe(7);
    expect(result!.centroKhz).toBe(177_000);
    expect(result!.etiqueta).toBe("Canal 7");
  });

  it("TV canal 14 = 470–476 MHz centro 473000", () => {
    const result = canalDeFrecuencia("tv-uhf", 473_000);
    expect(result).not.toBeNull();
    expect(result!.canal).toBe(14);
    expect(result!.centroKhz).toBe(473_000);
    expect(result!.etiqueta).toBe("Canal 14");
  });
});

describe("frecuenciaDeCanal: inversa de canalDeFrecuencia", () => {
  it("ida y vuelta FM", () => {
    const canal = canalDeFrecuencia("fm", 98_100);
    if (canal) {
      const freq = frecuenciaDeCanal("fm", canal.canal);
      expect(freq).toBe(canal.centroKhz);
    }
  });

  it("ida y vuelta AM", () => {
    const canal = canalDeFrecuencia("am", 1_010);
    if (canal) {
      const freq = frecuenciaDeCanal("am", canal.canal);
      expect(freq).toBe(canal.centroKhz);
    }
  });

  it("ida y vuelta TV VHF bajo canal 2", () => {
    const freq = frecuenciaDeCanal("tv-vhf-bajo", 2);
    expect(freq).toBe(57_000);
  });

  it("ida y vuelta TV VHF alto canal 7", () => {
    const freq = frecuenciaDeCanal("tv-vhf-alto", 7);
    expect(freq).toBe(177_000);
  });

  it("ida y vuelta TV UHF canal 14", () => {
    const freq = frecuenciaDeCanal("tv-uhf", 14);
    expect(freq).toBe(473_000);
  });
});

describe("bandaDeFrecuencia", () => {
  it("98100 kHz → fm", () => {
    expect(bandaDeFrecuencia(98_100)).toBe("fm");
  });

  it("1010 kHz → am", () => {
    expect(bandaDeFrecuencia(1_010)).toBe("am");
  });

  it("57000 kHz → tv-vhf-bajo", () => {
    expect(bandaDeFrecuencia(57_000)).toBe("tv-vhf-bajo");
  });

  it("177000 kHz → tv-vhf-alto", () => {
    expect(bandaDeFrecuencia(177_000)).toBe("tv-vhf-alto");
  });

  it("473000 kHz → tv-uhf", () => {
    expect(bandaDeFrecuencia(473_000)).toBe("tv-uhf");
  });

  it("fuera de todas las bandas → null", () => {
    expect(bandaDeFrecuencia(100)).toBeNull();
    expect(bandaDeFrecuencia(50_000)).toBeNull();
    expect(bandaDeFrecuencia(150_000)).toBeNull();
    expect(bandaDeFrecuencia(1_000_000)).toBeNull();
  });
});

describe("canalesEnRango", () => {
  it("FM rango limitado devuelve centros en kHz", () => {
    const canales = canalesEnRango("fm", 98_000, 98_500, 10);
    expect(canales.length).toBeLessThanOrEqual(10);
    expect(canales.every((c) => c >= 98_000 && c <= 98_500)).toBe(true);
  });

  it("AM rango devuelve centros", () => {
    const canales = canalesEnRango("am", 1_000, 1_050, 10);
    expect(canales.length).toBeGreaterThan(0);
  });
});

describe("etiquetaFrecuencia", () => {
  it("98100 kHz → «98,1 MHz»", () => {
    expect(etiquetaFrecuencia(98_100)).toBe("98,1 MHz");
  });

  it("1010 kHz → «1010 kHz»", () => {
    expect(etiquetaFrecuencia(1_010)).toBe("1010 kHz");
  });

  it("usa coma decimal española", () => {
    expect(etiquetaFrecuencia(100_500)).toBe("100,5 MHz");
  });
});