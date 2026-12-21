/**
 * SEN1220R · posiciones del radar 2D: de las medidas reales (GPS, RSSI, ida y vuelta, saltos) a un punto del lienzo,
 * y la pasada de separación que no encima nada y conserva el orden radial.
 */
import { describe, expect, it } from "vitest";
import {
  MODELO_RSSI, ZONAS, anguloEstable, colocarEnRadar, distanciaGps, distanciaPorRssi, estimarPosicion, radioDe,
  solapes, type PosicionEstimada,
} from "../posiciones-radar";

const MADRID = { lat: 40.4168, lon: -3.7038 };

describe("distancia por RSSI (modelo log-distancia por tipo de antena)", () => {
  it("BLE: −59 dBm a 1 m y n = 2 → −79 dBm son 10 m", () => {
    expect(MODELO_RSSI.ble.rssi1m).toBe(-59);
    expect(distanciaPorRssi(-59, "ble").distanciaM).toBeCloseTo(1, 5);
    expect(distanciaPorRssi(-79, "ble").distanciaM).toBeCloseTo(10, 5);
  });

  it("Wi-Fi: −40 dBm a 1 m y n = 3 → −70 dBm son 10 m", () => {
    expect(distanciaPorRssi(-70, "wifi").distanciaM).toBeCloseTo(10, 5);
  });

  it("LoRa: −17 dBm a 1 m y n = 2,7 → −44 dBm son 10 m", () => {
    expect(distanciaPorRssi(-44, "lora").distanciaM).toBeCloseTo(10, 5);
  });

  it("la incertidumbre sale del desvanecimiento (σ) y crece con la distancia", () => {
    const cerca = distanciaPorRssi(-65, "ble");
    const lejos = distanciaPorRssi(-90, "ble");
    expect(cerca.incertidumbreM).toBeGreaterThan(0);
    expect(lejos.incertidumbreM).toBeGreaterThan(cerca.incertidumbreM);
    // σ = 6 dB, n = 2 → factor 10^(6/20) ≈ 2 → ±(d·(2−1)) ≈ ±d
    expect(cerca.incertidumbreM / cerca.distanciaM).toBeCloseTo(10 ** (6 / 20) - 1, 3);
  });

  it("nunca da menos de 0,1 m ni números raros con RSSI imposibles", () => {
    expect(distanciaPorRssi(10, "ble").distanciaM).toBeGreaterThanOrEqual(0.1);
  });
});

describe("GPS relativo", () => {
  it("un punto 0,009° al norte está a ~1 km y arriba en la pantalla", () => {
    const r = distanciaGps(MADRID, { lat: MADRID.lat + 0.009, lon: MADRID.lon });
    expect(r.distanciaM).toBeGreaterThan(990);
    expect(r.distanciaM).toBeLessThan(1010);
    // Ángulo de pantalla (y hacia abajo): el norte es −π/2.
    expect(r.angulo).toBeCloseTo(-Math.PI / 2, 2);
  });

  it("al este queda a la derecha (ángulo 0)", () => {
    const r = distanciaGps(MADRID, { lat: MADRID.lat, lon: MADRID.lon + 0.01 });
    expect(Math.abs(r.angulo)).toBeLessThan(0.01);
  });
});

describe("ángulo estable", () => {
  it("es determinista, está en [0, 2π) y separa ids distintos", () => {
    const a = anguloEstable("neuron:62d50afc");
    expect(anguloEstable("neuron:62d50afc")).toBe(a);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThan(2 * Math.PI);
    expect(anguloEstable("neuron:9a543488")).not.toBe(a);
  });
});

describe("estimarPosicion: de qué fuente sale cada posición", () => {
  it("GPS de los dos extremos manda sobre el RSSI", () => {
    const p = estimarPosicion({ id: "a", rssiDbm: -60, tipoRadio: "ble", gps: { lat: MADRID.lat + 0.0009, lon: MADRID.lon } }, { gps: MADRID });
    expect(p.fuente).toBe("gps");
    expect(p.anguloMedido).toBe(true);
    expect(p.distanciaM).toBeGreaterThan(90);
  });

  it("sin GPS propio, el GPS ajeno no sirve: usa el RSSI y un ángulo estable", () => {
    const p = estimarPosicion({ id: "a", rssiDbm: -79, tipoRadio: "ble", gps: { lat: 1, lon: 1 } }, { gps: null });
    expect(p.fuente).toBe("rssi");
    expect(p.distanciaM).toBeCloseTo(10, 3);
    expect(p.anguloMedido).toBe(false);
    expect(p.angulo).toBe(anguloEstable("a"));
  });

  it("solo ida y vuelta: fuente «rtt», sin metros (el RTT no mide distancia física)", () => {
    const p = estimarPosicion({ id: "b", rttMs: 12 }, {});
    expect(p.fuente).toBe("rtt");
    expect(p.distanciaM).toBeNull();
    expect(p.rttMs).toBe(12);
    expect(p.detalle).toMatch(/no son metros/);
  });

  it("solo saltos: fuente «saltos», al anillo exterior", () => {
    const p = estimarPosicion({ id: "c", saltos: 2 }, {});
    expect(p.fuente).toBe("saltos");
    expect(p.radio).toBeGreaterThanOrEqual(ZONAS.saltos.desde);
  });

  it("nada medido: «sin medir», en el borde y dicho así", () => {
    const p = estimarPosicion({ id: "d" }, {});
    expect(p.fuente).toBe("sin medir");
    expect(p.distanciaM).toBeNull();
    expect(p.incertidumbreM).toBeNull();
    expect(p.radio).toBe(ZONAS.sinMedir.desde);
  });

  it("una distancia RF ya calculada (SNR del radio) cuenta como RF con su incertidumbre", () => {
    const p = estimarPosicion({ id: "e", distanciaRfM: 300, incertidumbreRfM: 150, tipoRadio: "lora" }, {});
    expect(p.fuente).toBe("rssi");
    expect(p.distanciaM).toBe(300);
    expect(p.incertidumbreM).toBe(150);
  });

  it("orden radial: 1 m < 100 m < 5 ms < 300 ms < 1 salto < 3 saltos < sin medir", () => {
    const radios = [
      estimarPosicion({ id: "1", rssiDbm: -59, tipoRadio: "ble" }, {}),
      estimarPosicion({ id: "2", rssiDbm: -99, tipoRadio: "ble" }, {}),
      estimarPosicion({ id: "3", rttMs: 5 }, {}),
      estimarPosicion({ id: "4", rttMs: 300 }, {}),
      estimarPosicion({ id: "5", saltos: 1 }, {}),
      estimarPosicion({ id: "6", saltos: 3 }, {}),
      estimarPosicion({ id: "7" }, {}),
    ].map((p) => p.radio);
    for (let i = 1; i < radios.length; i++) expect(radios[i]).toBeGreaterThan(radios[i - 1]);
  });

  it("radioDe: escala log en metros dentro de su zona", () => {
    expect(radioDe({ fuente: "rssi", distanciaM: 1, rttMs: null, saltos: null })).toBeCloseTo(ZONAS.metros.desde, 5);
    expect(radioDe({ fuente: "gps", distanciaM: 10_000, rttMs: null, saltos: null })).toBeCloseTo(ZONAS.metros.hasta, 5);
  });
});

function nube(n: number, base: Partial<PosicionEstimada> = {}): (PosicionEstimada & { etiqueta: string })[] {
  // n aparatos a la MISMA distancia y casi el mismo ángulo: el peor caso para encimarse.
  return Array.from({ length: n }, (_, i) => ({
    ...estimarPosicion({ id: `ap-${i}`, rssiDbm: -70, tipoRadio: "ble" }, {}),
    angulo: 0.3 + i * 0.01,
    etiqueta: `Aparato número ${i}`,
    ...base,
  }));
}

describe("colocarEnRadar: centrado, proporcional y sin encimar", () => {
  it("se centra en el lienzo y el radio se ajusta al lado corto", () => {
    const ancho = colocarEnRadar(nube(1), { ancho: 1600, alto: 1000 });
    expect(ancho.centro).toEqual({ x: 800, y: 500 });
    expect(ancho.radioMax).toBeLessThanOrEqual(500);
    expect(ancho.radioMax).toBeGreaterThan(400);
    const alto = colocarEnRadar(nube(1), { ancho: 600, alto: 1000 });
    expect(alto.centro).toEqual({ x: 300, y: 500 });
    expect(alto.radioMax).toBeLessThanOrEqual(300);
  });

  it("cada marca está a radio × radioMax del centro cuando no choca con nada", () => {
    const [p] = nube(1);
    const r = colocarEnRadar([p], { ancho: 1000, alto: 1000 });
    const q = r.posiciones[0];
    expect(Math.hypot(q.x - 500, q.y - 500)).toBeCloseTo(p.radio * r.radioMax, 3);
    expect(q.desplazadoRad).toBe(0);
  });

  it("doce aparatos amontonados: ninguna marca ni etiqueta se encima y el radio no cambia", () => {
    const entrada = nube(12);
    const r = colocarEnRadar(entrada, { ancho: 1000, alto: 1000 });
    expect(solapes(r.posiciones)).toEqual([]);
    for (const q of r.posiciones) {
      const orig = entrada.find((e) => e.id === q.id)!;
      expect(Math.hypot(q.x - r.centro.x, q.y - r.centro.y) / r.radioMax).toBeGreaterThanOrEqual(orig.radio - 1e-6);
    }
  });

  it("conserva el orden radial aunque tenga que separar", () => {
    const entrada = [
      ...nube(6),
      ...Array.from({ length: 6 }, (_, i) => ({ ...estimarPosicion({ id: `rtt-${i}`, rttMs: 20 }, {}), angulo: 0.3, etiqueta: `Por red ${i}` })),
      ...Array.from({ length: 4 }, (_, i) => ({ ...estimarPosicion({ id: `salto-${i}`, saltos: 2 }, {}), angulo: 0.3, etiqueta: `Relevo ${i}` })),
    ];
    const r = colocarEnRadar(entrada, { ancho: 900, alto: 700 });
    expect(solapes(r.posiciones)).toEqual([]);
    const dist = (id: string) => {
      const q = r.posiciones.find((x) => x.id === id)!;
      return Math.hypot(q.x - r.centro.x, q.y - r.centro.y);
    };
    const maxBle = Math.max(...entrada.filter((e) => e.id.startsWith("ap-")).map((e) => dist(e.id)));
    const minRtt = Math.min(...entrada.filter((e) => e.id.startsWith("rtt-")).map((e) => dist(e.id)));
    const maxRtt = Math.max(...entrada.filter((e) => e.id.startsWith("rtt-")).map((e) => dist(e.id)));
    const minSalto = Math.min(...entrada.filter((e) => e.id.startsWith("salto-")).map((e) => dist(e.id)));
    expect(minRtt).toBeGreaterThanOrEqual(maxBle);
    expect(minSalto).toBeGreaterThanOrEqual(maxRtt);
  });

  it("es determinista", () => {
    const a = colocarEnRadar(nube(8), { ancho: 1000, alto: 800 });
    const b = colocarEnRadar(nube(8), { ancho: 1000, alto: 800 });
    expect(a).toEqual(b);
  });

  it("las etiquetas no se salen del lienzo: a la derecha del todo se ponen a la izquierda", () => {
    const p = { ...estimarPosicion({ id: "borde", saltos: 3 }, {}), angulo: 0, etiqueta: "Una etiqueta bastante larga" };
    const r = colocarEnRadar([p], { ancho: 1000, alto: 1000 });
    const q = r.posiciones[0];
    expect(q.lado).toBe("izq");
    expect(q.caja.x).toBeGreaterThanOrEqual(0);
    expect(q.caja.x + q.caja.ancho).toBeLessThanOrEqual(1000);
  });

  it("nada tapa a «Tú» en el centro", () => {
    const p = { ...estimarPosicion({ id: "pegado", rssiDbm: -40, tipoRadio: "ble" }, {}), angulo: Math.PI, etiqueta: "Pegado" };
    const r = colocarEnRadar([p], { ancho: 1000, alto: 1000 });
    expect(solapes(r.posiciones, r.centroCaja)).toEqual([]);
  });
});
