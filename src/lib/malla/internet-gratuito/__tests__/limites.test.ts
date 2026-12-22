import { describe, expect, it } from "vitest";
import { AJUSTES_PUERTA_POR_DEFECTO, decidirServir } from "@/lib/malla/puerta/politica";
import { apagar, encender, GRATUITO_APAGADO, gratuitoActivo, sanearGratuito } from "../ajustes";
import { crearEnlaceGratuito } from "../enlace-puerta";
import { ANTENAS, gamaDeAparato, limiteAntena, ofertaInternet, repartirEntreAntenas, repartirEntreUsuarios, type EntradaLimite } from "../limites-antena";
import { crearRitmo } from "../ritmo";

const base: EntradaLimite = { antena: "wifi", capacidadKbps: 40_000, gama: "media", bateria: null, cargando: false, bateriaMin: 0.3 };

describe("límite por antena", () => {
  it("lo propio y lo ofrecido son siempre el mismo número", () => {
    for (const antena of ANTENAS)
      for (const gama of ["baja", "media", "alta"] as const)
        for (const bateria of [null, 0.1, 0.45, 0.9])
          for (const manualKbps of [null, 0, 700, 1e9]) {
            const l = limiteAntena({ ...base, antena, gama, bateria, manualKbps });
            expect(l.mallaKbps).toBe(l.propioKbps);
            expect(l.propioKbps + l.mallaKbps).toBeLessThanOrEqual(50_000);
          }
  });
  it("es proporcional a la capacidad y a la gama", () => {
    expect(limiteAntena(base).mallaKbps).toBe(12_000);
    expect(limiteAntena({ ...base, capacidadKbps: 4_000 }).mallaKbps).toBe(1_200);
    expect(limiteAntena({ ...base, gama: "baja" }).mallaKbps).toBe(8_000);
    expect(gamaDeAparato(null, 8)).toBe("baja");
  });
  it("relevar por la misma radio cuesta el doble de aire", () => {
    expect(limiteAntena({ ...base, mismaRadio: true }).mallaKbps).toBe(6_000);
  });
  it("con poca batería deja de ofrecer; cargando, no", () => {
    expect(limiteAntena({ ...base, bateria: 0.2 })).toMatchObject({ mallaKbps: 0, motivo: "bateria" });
    expect(limiteAntena({ ...base, bateria: 0.2, cargando: true }).mallaKbps).toBe(12_000);
    expect(limiteAntena({ ...base, bateria: 0.5 })).toMatchObject({ mallaKbps: 6_000, motivo: "bateria-justa" });
  });
  it("LoRa y NFC no llevan navegación aunque se escriba un límite", () => {
    expect(limiteAntena({ ...base, antena: "lora", manualKbps: 500 }).mallaKbps).toBe(0);
    expect(limiteAntena({ ...base, antena: "nfc" }).motivo).toBe("solo-senal");
  });
});

describe("cuándo se presta la salida", () => {
  const e = { activo: true, conInternet: true, conexion: "limitada" as const, permisoLimitada: null, mbLimitadaHoy: 0 };
  it("datos limitados: nunca sin permiso escrito a mano, y solo hasta su tope", () => {
    expect(ofertaInternet(e)).toEqual({ aporta: false, motivo: "limitada" });
    expect(ofertaInternet({ ...e, permisoLimitada: { kbps: 500, mbDia: 100 } })).toMatchObject({ aporta: true, topeKbps: 500 });
    expect(ofertaInternet({ ...e, permisoLimitada: { kbps: 500, mbDia: 100 }, mbLimitadaHoy: 100 })).toEqual({ aporta: false, motivo: "tope-dia" });
  });
  it("una conexión sin clasificar no se da por libre", () => {
    expect(ofertaInternet({ ...e, conexion: "desconocida" })).toEqual({ aporta: false, motivo: "desconocida" });
    expect(ofertaInternet({ ...e, conexion: "desconocida", permisoLimitada: { kbps: 1, mbDia: 1 } }).aporta).toBe(false);
  });
  it("la puerta lo respeta también si el navegador no ve que la red es limitada", () => {
    const aj = encender(GRATUITO_APAGADO, AJUSTES_PUERTA_POR_DEFECTO, 1).puerta;
    const s = { id: "x", mismaCuenta: false, ambito: "publica" as const };
    const est = { conInternet: true, bateria: null, cargando: true, medida: false };
    const uso = { bytesHoyGrupo: 0, tunelesGrupo: 0 };
    expect(decidirServir(aj, s, { ...est, prestaPublica: false }, uso)).toMatchObject({ veredicto: "denegar", motivo: "red-medida" });
    expect(decidirServir(aj, s, { ...est, prestaPublica: true, medida: true }, uso).veredicto).toBe("permitir");
    expect(decidirServir(aj, s, { ...est, medida: true }, uso).veredicto).toBe("denegar"); // regla de siempre
  });
});

describe("términos", () => {
  it("aceptar enciende ofrecer y usar; apagar devuelve lo que había", () => {
    const antes = { ...AJUSTES_PUERTA_POR_DEFECTO, publica: { ...AJUSTES_PUERTA_POR_DEFECTO.publica, usar: true } };
    const a = encender(GRATUITO_APAGADO, antes, 5);
    expect(a.puerta.publica).toMatchObject({ ofrecer: true, usar: true });
    const otra = encender(a.gratuito, a.puerta, 6); // aceptar dos veces no pierde lo anterior
    const b = apagar(otra.gratuito, otra.puerta);
    expect(b.puerta.publica).toEqual(antes.publica);
    expect(gratuitoActivo(b.gratuito)).toBe(false);
  });
  it("lo guardado que no se entiende, o con términos viejos, queda apagado", () => {
    for (const x of [null, "a", { terminos: true }, { terminos: { version: 0, en: 1 } }, { limitada: { kbps: -1, mbDia: 5 } }]) {
      const g = sanearGratuito(x);
      expect(gratuitoActivo(g)).toBe(false);
      expect(g.limitada).toBeNull();
    }
  });
});

describe("repartos", () => {
  it("los instalados pesan el doble y lo que sobra se aprovecha", () => {
    const u = (id: string, instalado: boolean, demandaKbps: number) => ({ id, instalado, demandaKbps });
    const r = repartirEntreUsuarios(900, [u("app", true, 5000), u("inv", false, 5000)]);
    expect(r.app).toBeCloseTo(600);
    expect(r.inv).toBeCloseTo(300);
    expect(repartirEntreUsuarios(900, [u("app", true, 100), u("inv", false, 5000)]).inv).toBeCloseTo(800);
  });
  it("fracciona entre antenas sin pasar de lo libre ni usar LoRa", () => {
    const r = repartirEntreAntenas(1500, { wifi: 900, bluetooth: 100, lora: 50 });
    expect(r).toEqual({ wifi: 900, bluetooth: 100 });
    expect(repartirEntreAntenas(500, { wifi: 900, bluetooth: 100 })).toEqual({ wifi: 450, bluetooth: 50 });
    expect(repartirEntreAntenas(500, {})).toEqual({});
  });
});

describe("ritmo", () => {
  const reloj = () => {
    let t = 0;
    return { ahora: () => t, esperar: async (ms: number) => void (t += ms) };
  };
  it("la media no pasa del límite", async () => {
    const r = reloj();
    const ritmo = crearRitmo({ limiteKbps: () => 800, ...r });
    for (let i = 0; i < 100; i++) await ritmo.tomar("wifi", "ofrecido", 10_000); // 8 Mbit
    expect(r.ahora()).toBeGreaterThanOrEqual(9_700);
    expect(r.ahora()).toBeLessThanOrEqual(10_000);
  });
  it("con el límite en cero no envía nada", async () => {
    expect(await crearRitmo({ limiteKbps: () => 0, ...reloj() }).tomar("wifi", "propio", 1)).toBe(false);
  });
  it("el tope del día de datos limitados sobrevive a un reinicio y corta", async () => {
    const m = new Map<string, string>();
    const almacen = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const nuevo = () => crearEnlaceGratuito({
      ajustes: () => ({ ...GRATUITO_APAGADO, terminos: { version: 1, en: 1 }, limitada: { kbps: 1000, mbDia: 1 } }),
      declarada: () => true, fisico: () => ({ bateria: null, cargando: true }), conInternet: () => true, almacen, antenaDe: () => "wifi", entorno: () => ({}), ...reloj(),
    });
    const a = nuevo();
    expect(a.presta()).toBe(true);
    await a.ritmo("v", "ofrecido", 1024 * 1024);
    expect(a.presta()).toBe(false);
    expect(nuevo().oferta()).toEqual({ aporta: false, motivo: "tope-dia" });
  });
});
