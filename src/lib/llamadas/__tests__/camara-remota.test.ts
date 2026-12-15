// @vitest-environment jsdom
/**
 * LLA1214A · cámara remota: anuncios, rutas y usabilidad.
 * Prueba comportamiento puro: tipos, validación, rutas y filtrado.
 */
import { describe, expect, it } from "vitest";
import {
  FLUJO_CAMARA,
  AnuncioCamara,
  leerAnuncioCamara,
  anuncioDeCamara,
  origenesDesdeAnuncios,
  rutaMejor,
  camaraRemotaUsable,
  type OrigenCamaraRemota,
} from "@/lib/llamadas/camara-remota";

describe("FLUJO_CAMARA", () => {
  it("es el string 'cam'", () => {
    expect(FLUJO_CAMARA).toBe("cam");
  });
});

describe("AnuncioCamara", () => {
  it("define la estructura esperada", () => {
    const a: AnuncioCamara = { v: 1, k: "camara-remota", neurona: "n1", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: 1 };
    expect(a).toMatchObject({ v: 1, k: "camara-remota", neurona: "n1", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: 1 });
  });
});

describe("leerAnuncioCamara", () => {
  it("devuelve null para entradas no objeto", () => {
    expect(leerAnuncioCamara(null)).toBeNull();
    expect(leerAnuncioCamara(undefined)).toBeNull();
    expect(leerAnuncioCamara("string")).toBeNull();
    expect(leerAnuncioCamara(42)).toBeNull();
    expect(leerAnuncioCamara({})).toBeNull();
  });

  it("devuelve null si falta campo obligatorio", () => {
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", activa: true })).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", t: 1 })).toBeNull();
  });

  it("valida v === 1", () => {
    expect(leerAnuncioCamara({ v: 2, k: "camara-remota", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: 1 })).toBeNull();
    expect(leerAnuncioCamara({ v: "1", k: "camara-remota", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: 1 })).toBeNull();
  });

  it("valida k === 'camara-remota'", () => {
    expect(leerAnuncioCamara({ v: 1, k: "otro", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: 1 })).toBeNull();
  });

  it("valida longitudes ≤ 80 en textos", () => {
    const largo = "a".repeat(81);
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: largo, nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: 1 })).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n", nombre: largo, flujo: "cam", cuenta: "c", activa: true, t: 1 })).toBeNull();
  });

  it("valida flujo === FLUJO_CAMARA (= 'cam')", () => {
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n", nombre: "n", flujo: "otro", cuenta: "c", activa: true, t: 1 })).toBeNull();
  });

  it("valida t es número finito", () => {
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: NaN })).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: Infinity })).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n", nombre: "n", flujo: "cam", cuenta: "c", activa: true, t: 1 })).not.toBeNull();
  });

  it("devuelve objeto validado cuando todo es correcto", () => {
    const result = leerAnuncioCamara({ v: 1, k: "camara-remota", neurona: "n1", nombre: "Nombre", flujo: "cam", cuenta: "cuenta1", activa: true, t: 1000 });
    expect(result).not.toBeNull();
    expect(result?.neurona).toBe("n1");
    expect(result?.flujo).toBe("cam");
    expect(result?.activa).toBe(true);
  });
});

describe("anuncioDeCamara", () => {
  it("crea un anuncio válido", () => {
    const a = anuncioDeCamara({ neurona: "n1", nombre: "Mi Nombre", cuenta: "c1", activa: true, t: Date.now() });
    expect(a.v).toBe(1);
    expect(a.k).toBe("camara-remota");
    expect(a.neurona).toBe("n1");
    expect(a.nombre).toBe("Mi Nombre");
    expect(a.cuenta).toBe("c1");
    expect(a.activa).toBe(true);
    expect(typeof a.t).toBe("number");
  });
});

describe("origenesDesdeAnuncios", () => {
  const ahora = Date.now();

  it("descarta anuncios de otra cuenta", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "n1", nombre: "Otra", cuenta: "cuentaB", activa: true, t: ahora }),
    ];
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "miNeurona", {}, ahora);
    expect(resultado).toEqual([]);
  });

  it("descarta anuncios de propia neurona (miNeurona)", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "miNeurona", nombre: "Mía", cuenta: "cuentaA", activa: true, t: ahora }),
    ];
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "miNeurona", {}, ahora);
    expect(resultado).toEqual([]);
  });

  it("descarta anuncios caducados (t viejo)", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "n1", nombre: "Viejo", cuenta: "cuentaA", activa: true, t: ahora - 100_000 }),
    ];
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "otraNeurona", {}, ahora, 30_000);
    expect(resultado).toEqual([]);
  });

  it("usa ruta de la tabla o 'ninguna' por defecto", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "n1", nombre: "Test", cuenta: "cuentaA", activa: true, t: ahora }),
    ];
    const rutas: Record<string, "webrtc" | "video-ligero" | "ninguna"> = { n1: "webrtc" };
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "otraNeurona", rutas, ahora);
    expect(resultado[0].ruta).toBe("webrtc");
  });

  it("usa 'ninguna' cuando la neurona no tiene ruta definida", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "n1", nombre: "Test", cuenta: "cuentaA", activa: true, t: ahora }),
    ];
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "otraNeurona", {}, ahora);
    expect(resultado[0].ruta).toBe("ninguna");
  });

  it("ordena por nombre", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "n3", nombre: "Zebra", cuenta: "cuentaA", activa: true, t: ahora }),
      anuncioDeCamara({ neurona: "n1", nombre: "Alfa", cuenta: "cuentaA", activa: true, t: ahora }),
      anuncioDeCamara({ neurona: "n2", nombre: "Beta", cuenta: "cuentaA", activa: true, t: ahora }),
    ];
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "otraNeurona", {}, ahora);
    expect(resultado.map((r) => r.nombre)).toEqual(["Alfa", "Beta", "Zebra"]);
  });

  it("resuelve duplicados: gana el t más nuevo", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "n1", nombre: "Test", cuenta: "cuentaA", activa: true, t: ahora - 1000 }),
      anuncioDeCamara({ neurona: "n1", nombre: "Test", cuenta: "cuentaA", activa: true, t: ahora }),
    ];
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "otraNeurona", {}, ahora);
    expect(resultado.length).toBe(1);
    expect(resultado[0].t).toBe(ahora);
  });

  it("solo anuncios válidos y activos", () => {
    const anuncios = [
      anuncioDeCamara({ neurona: "n1", nombre: "Activo", cuenta: "cuentaA", activa: true, t: ahora }),
      anuncioDeCamara({ neurona: "n2", nombre: "Inactivo", cuenta: "cuentaA", activa: false, t: ahora }),
      anuncioDeCamara({ neurona: "n3", nombre: "Malo", cuenta: "cuentaA", activa: true, t: NaN }), // inválido
    ];
    const resultado = origenesDesdeAnuncios(anuncios, "cuentaA", "otraNeurona", {}, ahora);
    expect(resultado.length).toBe(1);
    expect(resultado[0].nombre).toBe("Activo");
  });
});

describe("rutaMejor", () => {
  it("LAN o Wi‑Fi directo → webrtc", () => {
    expect(rutaMejor({ webrtcLan: true, wifiDirecto: false, bluetooth: false })).toBe("webrtc");
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: true, bluetooth: false })).toBe("webrtc");
  });

  it("solo Bluetooth → video-ligero", () => {
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: false, bluetooth: true })).toBe("video-ligero");
  });

  it("nada → ninguna", () => {
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: false, bluetooth: false })).toBe("ninguna");
  });

  it("cubre las 4 combinaciones principales", () => {
    // webrtcLan true, resto false → webrtc
    expect(rutaMejor({ webrtcLan: true, wifiDirecto: false, bluetooth: false })).toBe("webrtc");
    // webrtcLan false, wifiDirecto true → webrtc
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: true, bluetooth: false })).toBe("webrtc");
    // webrtcLan false, wifiDirecto false, bluetooth true → video-ligero
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: false, bluetooth: true })).toBe("video-ligero");
    // todo false → ninguna
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: false, bluetooth: false })).toBe("ninguna");
  });
});

describe("camaraRemotaUsable", () => {
  it("ruta 'ninguna' devuelve ok false con motivo", () => {
    const o: OrigenCamaraRemota = { neurona: "n1", nombreNeurona: "N", flujo: "cam", ruta: "ninguna" } as OrigenCamaraRemota;
    const result = camaraRemotaUsable(o);
    expect(result.ok).toBe(false);
    expect(result.motivo).toBe("No hay enlace con esa neurona");
  });

  it("otra ruta devuelve ok true", () => {
    const o: OrigenCamaraRemota = { neurona: "n1", nombreNeurona: "N", flujo: "cam", ruta: "webrtc" } as OrigenCamaraRemota;
    const result = camaraRemotaUsable(o);
    expect(result.ok).toBe(true);

    const o2: OrigenCamaraRemota = { neurona: "n1", nombreNeurona: "N", flujo: "cam", ruta: "video-ligero" } as OrigenCamaraRemota;
    const result2 = camaraRemotaUsable(o2);
    expect(result2.ok).toBe(true);
  });
});