import { describe, expect, it } from "vitest";
import {
  anuncioDeCamara,
  camaraRemotaUsable,
  FLUJO_CAMARA,
  leerAnuncioCamara,
  origenesDesdeAnuncios,
  rutaMejor,
} from "../camara-remota";

describe("FLUJO_CAMARA", () => {
  it("es la cadena constante", () => {
    expect(FLUJO_CAMARA).toBe("cam");
  });
});

describe("leerAnuncioCamara", () => {
  it("devuelve null para valores no válidos", () => {
    expect(leerAnuncioCamara(null)).toBeNull();
    expect(leerAnuncioCamara(undefined)).toBeNull();
    expect(leerAnuncioCamara({})).toBeNull();
    expect(leerAnuncioCamara({ v: 2 })).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "otro" })).toBeNull();
  });

  it("devuelve null si los textos exceden 80 caracteres", () => {
    const largo = "a".repeat(81);
    const x = { v: 1, k: "camara-remota" as const, neurona: "n1", nombre: largo, flujo: "cam", cuenta: "c1", activa: true, t: 1000 };
    expect(leerAnuncioCamara(x)).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota" as const, neurona: "n1", nombre: "n", flujo: "cam", cuenta: largo, activa: true, t: 1000 })).toBeNull();
  });

  it("devuelve null si flujo no es FLUJO_CAMARA", () => {
    const x = { v: 1, k: "camara-remota" as const, neurona: "n1", nombre: "n", flujo: "other", cuenta: "c1", activa: true, t: 1000 };
    expect(leerAnuncioCamara(x)).toBeNull();
  });

  it("devuelve null si t no es un número finito", () => {
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota" as const, neurona: "n1", nombre: "n", flujo: "cam", cuenta: "c1", activa: true, t: NaN })).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota" as const, neurona: "n1", nombre: "n", flujo: "cam", cuenta: "c1", activa: true, t: Infinity })).toBeNull();
    expect(leerAnuncioCamara({ v: 1, k: "camara-remota" as const, neurona: "n1", nombre: "n", flujo: "cam", cuenta: "c1", activa: true, t: -Infinity })).toBeNull();
  });

  it("devuelve el anuncio válido", () => {
    const x = { v: 1, k: "camara-remota" as const, neurona: "n1", nombre: "Nombre", flujo: "cam", cuenta: "c1", activa: true, t: 1000 };
    expect(leerAnuncioCamara(x)).toEqual(x);
  });
});

describe("anuncioDeCamara", () => {
  it("crea un anuncio con flujo = FLUJO_CAMARA", () => {
    const a = anuncioDeCamara({ neurona: "n1", nombre: "iPhone", cuenta: "c1", activa: true, t: 1000 });
    expect(a.flujo).toBe(FLUJO_CAMARA);
    expect(a.v).toBe(1);
    expect(a.k).toBe("camara-remota");
  });
});

describe("origenesDesdeAnuncios", () => {
  const miCuenta = "c1";
  const miNeurona = "n1";
  const ahora = 10000;

  it("filtra anuncios de otra cuenta", () => {
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Cámara Otra", flujo: "cam", cuenta: "c2", activa: true, t: ahora - 1000 },
    ];
    const rutas: Record<string, "webrtc" | "video-ligero" | "ninguna"> = {};
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, rutas, ahora);
    expect(r).toEqual([]);
  });

  it("filtra anuncios caducados", () => {
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Cámara", flujo: "cam", cuenta: miCuenta, activa: true, t: ahora - 31_000 },
    ];
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, {}, ahora);
    expect(r).toEqual([]);
  });

  it("filtra anuncios inactivos", () => {
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Cámara", flujo: "cam", cuenta: miCuenta, activa: false, t: ahora - 1000 },
    ];
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, {}, ahora);
    expect(r).toEqual([]);
  });

  it("filtra anuncios de mi propia neurona", () => {
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: miNeurona, nombre: "Propia", flujo: "cam", cuenta: miCuenta, activa: true, t: ahora - 1000 },
    ];
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, {}, ahora);
    expect(r).toEqual([]);
  });

  it("filtra anuncios inválidos", () => {
    const anuncios = [null, undefined, { v: 2 }, { neurona: "n2" }];
    const r = origenesDesdeAnuncios(anuncios as unknown as readonly unknown[], miCuenta, miNeurona, {}, ahora);
    expect(r).toEqual([]);
  });

  it("usa la ruta indicada por el mapa de rutas", () => {
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Cámara", flujo: "cam", cuenta: miCuenta, activa: true, t: ahora - 1000 },
    ];
    const rutas: Record<string, "webrtc" | "video-ligero" | "ninguna"> = { n2: "webrtc" };
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, rutas, ahora);
    expect(r[0].ruta).toBe("webrtc");
  });

  it("usa 'ninguna' si la neurona no tiene ruta", () => {
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Cámara", flujo: "cam", cuenta: miCuenta, activa: true, t: ahora - 1000 },
    ];
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, {}, ahora);
    expect(r[0].ruta).toBe("ninguna");
  });

  it("resuelve duplicados con el t más nuevo", () => {
    const t1 = ahora - 2000;
    const t2 = ahora - 500;
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Cámara1", flujo: "cam", cuenta: miCuenta, activa: true, t: t1 },
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Cámara2", flujo: "cam", cuenta: miCuenta, activa: true, t: t2 },
    ];
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, {}, ahora);
    expect(r).toHaveLength(1);
    expect(r[0].nombreNeurona).toBe("Cámara2");
  });

  it("ordena por nombre", () => {
    const anuncios = [
      { v: 1, k: "camara-remota", neurona: "n2", nombre: "Z Cam", flujo: "cam", cuenta: miCuenta, activa: true, t: ahora - 1000 },
      { v: 1, k: "camara-remota", neurona: "n3", nombre: "A Cam", flujo: "cam", cuenta: miCuenta, activa: true, t: ahora - 1000 },
    ];
    const rutas: Record<string, "webrtc" | "video-ligero" | "ninguna"> = { n2: "webrtc", n3: "video-ligero" };
    const r = origenesDesdeAnuncios(anuncios, miCuenta, miNeurona, rutas, ahora);
    expect(r[0].neurona).toBe("n3");
    expect(r[1].neurona).toBe("n2");
  });
});

describe("rutaMejor", () => {
  it("webrtc cuando hay LAN o Wi-Fi directo", () => {
    expect(rutaMejor({ webrtcLan: true, wifiDirecto: false, bluetooth: false })).toBe("webrtc");
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: true, bluetooth: false })).toBe("webrtc");
    expect(rutaMejor({ webrtcLan: true, wifiDirecto: true, bluetooth: true })).toBe("webrtc");
  });

  it("video-ligero solo con Bluetooth", () => {
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: false, bluetooth: true })).toBe("video-ligero");
  });

  it("ninguna cuando no hay enlace", () => {
    expect(rutaMejor({ webrtcLan: false, wifiDirecto: false, bluetooth: false })).toBe("ninguna");
  });
});

describe("camaraRemotaUsable", () => {
  it("devuelve motivo cuando la ruta es 'ninguna'", () => {
    const o = { neurona: "n2", nombreNeurona: "Test", flujo: "cam", ruta: "ninguna" as const };
    const r = camaraRemotaUsable(o);
    expect(r).toEqual({ ok: false, motivo: "No hay enlace con esa neurona" });
  });

  it("devuelve ok true cuando la ruta no es 'ninguna'", () => {
    const o = { neurona: "n2", nombreNeurona: "Test", flujo: "cam", ruta: "webrtc" as const };
    const r = camaraRemotaUsable(o);
    expect(r).toEqual({ ok: true });
  });
});