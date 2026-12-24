import { describe, expect, it } from "vitest";
import { AJUSTES_PUERTA_POR_DEFECTO, decidirServir } from "@/lib/malla/puerta/politica";
import { apagar, encender, GRATUITO_APAGADO, gratuitoActivo, sanearGratuito } from "../ajustes";
import { crearEnlaceGratuito } from "../enlace-puerta";
import { ANTENAS, gamaDeAparato, limiteAntena, ofertaInternet, type EntradaLimite, type PermisoLimitada } from "../limites-antena";
import { crearMedidorDatos } from "../medidor-datos";
import { crearRitmo } from "../ritmo";

const reloj = () => {
  let t = 0;
  return { ahora: () => t, esperar: async (ms: number) => void (t += ms) };
};
const permiso: PermisoLimitada = { kbps: 500, mb: 100, cada: "dia", cuenta: "compartido", alLlegar: "parar" };
const base: EntradaLimite = { antena: "wifi", capacidadKbps: 40_000, gama: "media", bateria: null, cargando: false, bateriaMin: 0.3 };

describe("límite por antena", () => {
  it("lo propio y lo ofrecido son el mismo número, salvo con la batería baja, que no ofrece", () => {
    for (const antena of ANTENAS)
      for (const gama of ["baja", "media", "alta"] as const)
        for (const bateria of [null, 0.1, 0.45, 0.9])
          for (const manualKbps of [null, 0, 700, 1e9]) {
            const l = limiteAntena({ ...base, antena, gama, bateria, manualKbps });
            expect(l.mallaKbps).toBe(bateria === 0.1 ? 0 : l.propioKbps);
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
  it("con poca batería deja de ofrecer y sigue usando la mitad; cargando, todo igual", () => {
    expect(limiteAntena({ ...base, bateria: 0.2 })).toMatchObject({ propioKbps: 6_000, mallaKbps: 0, motivo: "bateria" });
    expect(limiteAntena({ ...base, bateria: 0.2, manualKbps: 700 })).toMatchObject({ propioKbps: 700, mallaKbps: 0, motivo: "bateria" });
    expect(limiteAntena({ ...base, bateria: 0.2, cargando: true }).mallaKbps).toBe(12_000);
    expect(limiteAntena({ ...base, bateria: 0.5 })).toMatchObject({ mallaKbps: 6_000, motivo: "bateria-justa" });
  });
  it("LoRa y NFC no llevan navegación aunque se escriba un límite", () => {
    expect(limiteAntena({ ...base, antena: "lora", manualKbps: 500 }).mallaKbps).toBe(0);
    expect(limiteAntena({ ...base, antena: "nfc" }).motivo).toBe("solo-senal");
  });
});

describe("cuándo se presta la salida", () => {
  const e = { activo: true, conInternet: true, conexion: "limitada" as const, permisoLimitada: null, mbGastados: 0 };
  it("datos limitados: nunca sin permiso escrito a mano, y solo hasta su tope", () => {
    expect(ofertaInternet(e)).toEqual({ aporta: false, motivo: "limitada" });
    expect(ofertaInternet({ ...e, permisoLimitada: permiso })).toMatchObject({ aporta: true, topeKbps: 500 });
    expect(ofertaInternet({ ...e, permisoLimitada: permiso, mbGastados: 100 })).toEqual({ aporta: false, motivo: "tope-dia" });
    expect(ofertaInternet({ ...e, permisoLimitada: { ...permiso, cada: "mes" }, mbGastados: 100 })).toEqual({ aporta: false, motivo: "tope-mes" });
  });
  it("con la batería baja no se anuncia como salida, pero sigue navegando por la malla", async () => {
    const fisico = { bateria: 0.2, cargando: false };
    const e2 = crearEnlaceGratuito({
      ajustes: () => ({ ...GRATUITO_APAGADO, terminos: { version: 1, en: 1 } }),
      declarada: () => false, fisico: () => fisico, conInternet: () => true, mbGastados: () => 0, antenaDe: () => "wifi", entorno: () => ({}), ...reloj(),
    });
    expect(e2.presta()).toBe(false);
    expect(e2.oferta()).toEqual({ aporta: false, motivo: "bateria" });
    expect(await e2.ritmo("v", "propio", 1024)).toBe(true);
    fisico.cargando = true;
    expect(e2.presta()).toBe(true);
  });
  it("una conexión sin clasificar no se da por libre", () => {
    expect(ofertaInternet({ ...e, conexion: "desconocida" })).toEqual({ aporta: false, motivo: "desconocida" });
    expect(ofertaInternet({ ...e, conexion: "desconocida", permisoLimitada: permiso }).aporta).toBe(false);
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

describe("ritmo", () => {
  it("la media no pasa del límite", async () => {
    const r = reloj();
    const ritmo = crearRitmo({ limiteKbps: () => 800, ...r });
    for (let i = 0; i < 100; i++) await ritmo.tomar("wifi", "ofrecido", 10_000); // 8 Mbit
    expect(r.ahora()).toBeGreaterThanOrEqual(9_700);
    expect(r.ahora()).toBeLessThanOrEqual(10_000);
  });
  /** Una neurona con `conexiones` a la vez pidiendo sin parar durante `ms`; devuelve los bytes que se llevó. */
  const pedir = (ritmo: ReturnType<typeof crearRitmo>, quien: string, o: { conexiones: number; trozo: number; ms: number; peso?: number; desde?: number }) => {
    let dado = 0;
    const t0 = Date.now();
    const una = async () => {
      await new Promise((r) => setTimeout(r, o.desde ?? 0));
      while (Date.now() - t0 < o.ms) {
        await ritmo.tomar("wifi", "ofrecido", o.trozo, quien, o.peso);
        dado += o.trozo;
      }
    };
    return Promise.all(Array.from({ length: o.conexiones }, una)).then(() => dado);
  };
  it("a la vez, cada neurona recibe lo mismo: ni más conexiones ni trozos más grandes dan más", async () => {
    const ritmo = crearRitmo({ limiteKbps: () => 8000 });
    const [una, muchas] = await Promise.all([pedir(ritmo, "a", { conexiones: 2, trozo: 2048, ms: 800 }), pedir(ritmo, "b", { conexiones: 20, trozo: 8192, ms: 800 })]);
    expect(una / muchas).toBeGreaterThan(0.6);
    expect(una / muchas).toBeLessThan(1.5);
  });
  it("quien aporta recibe el doble", async () => {
    const ritmo = crearRitmo({ limiteKbps: () => 8000 });
    const [aporta, no] = await Promise.all([pedir(ritmo, "a", { conexiones: 4, trozo: 4096, ms: 800, peso: 2 }), pedir(ritmo, "b", { conexiones: 4, trozo: 4096, ms: 800 })]);
    expect(aporta / no).toBeGreaterThan(1.5);
    expect(aporta / no).toBeLessThan(2.5);
  });
  it("quien llega tarde entra a la par, no a cobrar lo de antes; y lo que nadie más usa es para quien pide", async () => {
    const ritmo = crearRitmo({ limiteKbps: () => 8000 });
    const [sola, tarde] = await Promise.all([pedir(ritmo, "a", { conexiones: 4, trozo: 4096, ms: 1200 }), pedir(ritmo, "b", { conexiones: 4, trozo: 4096, ms: 1200, desde: 600 })]);
    expect(sola + tarde).toBeGreaterThan(900_000); // 8000 kb/s durante 1,2 s son 1,2 MB
    expect(sola / tarde).toBeGreaterThan(2.2); // 600 ms sola y 600 ms a medias: 3 a 1
    expect(sola / tarde).toBeLessThan(4);
  });
  it("con el límite en cero no envía nada", async () => {
    expect(await crearRitmo({ limiteKbps: () => 0, ...reloj() }).tomar("wifi", "propio", 1)).toBe(false);
  });
  it("al salir de casa con datos móviles deja de ofrecer, aunque en casa se dijera «no es de pago» (INT1222-Z)", () => {
    let tipoRed = "wifi";
    const e = crearEnlaceGratuito({
      ajustes: () => ({ ...GRATUITO_APAGADO, terminos: { version: 1, en: 1 } }),
      declarada: () => false, fisico: () => ({ bateria: null, cargando: true }), conInternet: () => true,
      mbGastados: () => 0, antenaDe: () => "wifi", entorno: () => ({ tipoRed }), ...reloj(),
    });
    expect(e.presta()).toBe(true);
    tipoRed = "cellular";
    expect(e.oferta()).toEqual({ aporta: false, motivo: "limitada" });
  });
  it("el permiso guardado antes, con tope al día, sigue valiendo igual", () => {
    expect(sanearGratuito({ limitada: { kbps: 500, mbDia: 100 } }).limitada).toEqual(permiso);
    const mensual: PermisoLimitada = { ...permiso, cada: "mes", cuenta: "aparato", alLlegar: "apagar" };
    expect(sanearGratuito({ limitada: mensual }).limitada).toEqual(mensual);
  });
  it("el tope de datos limitados sobrevive a un reinicio y corta", () => {
    const m = new Map<string, string>();
    const almacen = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const nuevo = () => {
      const datos = crearMedidorDatos({ almacen });
      const enlace = crearEnlaceGratuito({
        ajustes: () => ({ ...GRATUITO_APAGADO, terminos: { version: 1, en: 1 }, limitada: { ...permiso, mb: 1 } }),
        declarada: () => true, fisico: () => ({ bateria: null, cargando: true }), conInternet: () => true, mbGastados: datos.mb, antenaDe: () => "wifi", entorno: () => ({}), ...reloj(),
      });
      return { datos, enlace };
    };
    const a = nuevo();
    expect(a.enlace.presta()).toBe(true);
    expect(a.enlace.topeAlcanzado()).toBe(false);
    a.datos.contar(1024 * 1024);
    expect(a.enlace.presta()).toBe(false);
    const b = nuevo();
    expect(b.enlace.oferta()).toEqual({ aporta: false, motivo: "tope-dia" });
    expect(b.enlace.topeAlcanzado()).toBe(true);
  });
});
