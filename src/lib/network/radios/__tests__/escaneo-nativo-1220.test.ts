/**
 * RAD1217B · escaneo nativo propio (Wi-Fi/BLE) → lecturas del espectrograma, y mezcla honesta de fuentes.
 * Puras: sin red, sin app nativa (lo que daría `radio_escaneo` y `ble_estado` va escrito a mano).
 */
import { describe, expect, test } from "vitest";
import {
  CANALES_ANUNCIO_BLE, FUENTE_BLE_NATIVO, FUENTE_WIFI_NATIVO, SIN_ESCANEO_NATIVO, añadirFila, crearCascada, frecuenciaBleKhz,
  juntarLecturasConNativo, lecturasDeEscaneoNativo, lecturasDeVecinosBle, leerEscaneoNativo, rotuloOrigenDatos,
} from "@/lib/network/radios";

const T = 1_766_200_000_000;

const crudoMac = {
  v: 1, medido_ms: T - 2_000, plataforma: "macos",
  wifi: {
    estado: "ok", motivo: "CoreWLAN",
    redes: [
      { canal: 6, banda: "2,4 GHz", ancho_mhz: 20, rssi_dbm: -48, ruido_dbm: -95, ssid: "Casa" },
      { canal: 36, banda: "5 GHz", ancho_mhz: 80, rssi_dbm: -67, ruido_dbm: null },
      { frecuencia_mhz: 2412, ancho_mhz: 20, rssi_dbm: -80 }, // Android: solo frecuencia
      { canal: 999, banda: "5 GHz", rssi_dbm: -50 }, // canal imposible: se salta
      { canal: 11, banda: "2,4 GHz", rssi_dbm: null }, // sin RSSI: se salta
      { canal: 1, banda: "2,4 GHz", rssi_dbm: "-40", bssid: "AA:BB:CC:DD:EE:FF" }, // tipo raro: se salta, y la MAC nunca se copia
    ],
  },
  ble: { estado: "ok", motivo: "CoreBluetooth", dispositivos: [{ rssi_dbm: -70, visto_hace_ms: 1_000 }, { rssi_dbm: -88, visto_hace_ms: 400_000 }, { rssi_dbm: -60, canal: 38, visto_hace_ms: 0 }] },
};

describe("leerEscaneoNativo", () => {
  test("acepta lo que da la app y descarta lo que no es un escaneo", () => {
    expect(leerEscaneoNativo(null)).toBeNull();
    expect(leerEscaneoNativo({ v: 1 })).toBeNull();
    expect(leerEscaneoNativo("hola")).toBeNull();
    const e = leerEscaneoNativo(crudoMac)!;
    expect(e.plataforma).toBe("macos");
    expect(e.wifi?.redes.length).toBe(4); // la de RSSI null se queda (luego no da lectura); la de RSSI texto se va
    expect(JSON.stringify(e)).not.toContain("AA:BB");
  });
});

describe("frecuenciaBleKhz", () => {
  test("canales de anuncio 37/38/39 y de datos 0–36 (Bluetooth Core 5.x, Vol 6 Parte B §1.4.1)", () => {
    expect(frecuenciaBleKhz(37)).toBe(2_402_000);
    expect(frecuenciaBleKhz(38)).toBe(2_426_000);
    expect(frecuenciaBleKhz(39)).toBe(2_480_000);
    expect(frecuenciaBleKhz(0)).toBe(2_404_000);
    expect(frecuenciaBleKhz(10)).toBe(2_424_000);
    expect(frecuenciaBleKhz(11)).toBe(2_428_000);
    expect(frecuenciaBleKhz(36)).toBe(2_478_000);
    expect(frecuenciaBleKhz(40)).toBeNull();
    expect(CANALES_ANUNCIO_BLE).toEqual([37, 38, 39]);
  });
});

describe("lecturasDeEscaneoNativo", () => {
  test("Wi-Fi: frecuencia por canal y banda (o la que da el sistema), con su ancho, fuente nativa y hora del escaneo", () => {
    const l = lecturasDeEscaneoNativo(leerEscaneoNativo(crudoMac), T);
    const wifi = l.filter((x) => x.fuente.startsWith(FUENTE_WIFI_NATIVO));
    expect(wifi.map((x) => x.frecuenciaKhz)).toEqual([2_437_000, 5_180_000, 2_412_000]);
    expect(wifi.map((x) => x.anchoKhz)).toEqual([20_000, 80_000, 20_000]);
    expect(wifi[0]).toMatchObject({ potenciaDbm: -48, ruidoDbm: -95, origen: "medida", medidoEn: T - 2_000 });
    expect(wifi[0].fuente).toBe(`${FUENTE_WIFI_NATIVO} · Mac`);
  });

  test("BLE sin canal: se reparte en los tres de anuncio (2 MHz); con canal, solo en ese; lo de hace >5 min no entra", () => {
    const l = lecturasDeEscaneoNativo(leerEscaneoNativo(crudoMac), T);
    const ble = l.filter((x) => x.fuente.startsWith(FUENTE_BLE_NATIVO));
    expect(ble.map((x) => [x.frecuenciaKhz, x.potenciaDbm])).toEqual([
      [2_402_000, -70], [2_426_000, -70], [2_480_000, -70], [2_426_000, -60],
    ]);
    expect(ble.every((x) => x.anchoKhz === 2_000 && x.origen === "medida")).toBe(true);
    expect(ble[0].medidoEn).toBe(T - 2_000 - 1_000);
  });

  test("un escaneo sin permiso o sin hora no da lecturas", () => {
    expect(lecturasDeEscaneoNativo(null, T)).toEqual([]);
    const sinHora = leerEscaneoNativo({ ...crudoMac, medido_ms: 0 });
    expect(sinHora === null || lecturasDeEscaneoNativo(sinHora, T).length === 0).toBe(true);
    const sinPermiso = leerEscaneoNativo({ ...crudoMac, wifi: { estado: "sin-permiso", motivo: "Ubicación", redes: [] }, ble: null })!;
    expect(lecturasDeEscaneoNativo(sinPermiso, T)).toEqual([]);
  });

  test("las lecturas nativas pintan la cascada real de 2,4 GHz (canal 6 = 2427–2447 MHz)", () => {
    let c = crearCascada({ modo: "real", desdeKhz: 2_400_000, hastaKhz: 2_500_000, resolucionKhz: 1000 })!;
    c = añadirFila(c, lecturasDeEscaneoNativo(leerEscaneoNativo(crudoMac), T), T);
    const fila = c.filas[0].potenciaDbm;
    expect(fila[37]).toBe(-48); // 2437 MHz
    expect(fila[2]).toBe(-70); // 2402 MHz (anuncio BLE 37)
    expect(fila[60]).toBeNull(); // 2460 MHz: nadie midió
    // El canal 36 (5 GHz) no cae en esta banda: se cuenta, no se pinta
    expect(c.descartadas).toEqual([{ motivo: "fuera del rango de la cascada", cantidad: 1 }]);
  });
});

describe("lecturasDeVecinosBle (lo que ya da ble_estado hoy)", () => {
  test("cada vecino oído es una lectura real en los canales de anuncio; sin radio, nada", () => {
    const est = { disponible: true, radio: "encendida", plataforma: "android", vecinos: [{ id: "v0a1b2c3d", rssi: -65, visto_hace_ms: 3_000 }, { id: "v00000000", rssi: -127, visto_hace_ms: 0 }] };
    const l = lecturasDeVecinosBle(est, T);
    expect(l.map((x) => x.frecuenciaKhz)).toEqual([2_402_000, 2_426_000, 2_480_000]);
    expect(l[0]).toMatchObject({ potenciaDbm: -65, medidoEn: T - 3_000, origen: "medida", fuente: `${FUENTE_BLE_NATIVO} · Android` });
    expect(lecturasDeVecinosBle({ ...est, radio: "apagada" }, T)).toEqual([]);
    expect(lecturasDeVecinosBle(null, T)).toEqual([]);
  });
});

describe("juntarLecturasConNativo y rotuloOrigenDatos", () => {
  const base = { radioLocal: null, radioLocalDisponible: false, senales: [], senalesEstado: "ok" };
  const radioMac = {
    v: 1 as const, at: T - 10_000,
    wifi: { interfaz: "en0", estado: "conectado" as const, tarjeta: null, actual: null, cercanas: [{ ssid: "x", canal: 6, banda: "2,4 GHz" as const, anchoMHz: 20, phy: null, seguridad: null, rssiDbm: -61, ruidoDbm: null }] },
    bluetooth: null,
  };

  test("nativa real > lo de hoy: con escaneo nativo de Wi-Fi no se repite el del sistema", () => {
    const r = juntarLecturasConNativo({ ...base, radioLocal: radioMac, radioLocalDisponible: true, nativo: { escaneo: leerEscaneoNativo(crudoMac), estadoBle: null, enApp: true, motivo: null } }, T);
    expect(r.lecturas.some((l) => l.fuente === "escaneo de Wi-Fi del sistema")).toBe(false);
    expect(r.lecturas.some((l) => l.fuente.startsWith(FUENTE_WIFI_NATIVO))).toBe(true);
    const sistema = r.fuentes.find((f) => f.id === "wifi-sistema")!;
    expect(sistema.estado).toBe("sin-lecturas");
    expect(sistema.motivo).toContain("escaneo nativo");
    expect(r.origen).toEqual({ nativo: true, texto: "escaneo nativo Wi-Fi · Mac · BLE · Mac" });
  });

  test("sin escaneo nativo de Wi-Fi se usa lo de hoy (sistema) y se dice", () => {
    const r = juntarLecturasConNativo({ ...base, radioLocal: radioMac, radioLocalDisponible: true, nativo: { escaneo: null, estadoBle: null, enApp: false, motivo: null } }, T);
    expect(r.lecturas.map((l) => l.fuente)).toEqual(["escaneo de Wi-Fi del sistema"]);
    expect(r.origen.nativo).toBe(false);
    expect(r.origen.texto).toBe(`escaneo de Wi-Fi del sistema (Genesis local) · ${SIN_ESCANEO_NATIVO}`);
  });

  test("BLE de ble_estado cuando la app aún no trae radio_escaneo, y lo dice", () => {
    const r = juntarLecturasConNativo({ ...base, nativo: { escaneo: null, estadoBle: { disponible: true, radio: "encendida", plataforma: "macos", vecinos: [{ id: "v1", rssi: -55, visto_hace_ms: 0 }] }, enApp: true, motivo: "esta versión de la app no trae radio_escaneo" } }, T);
    expect(r.lecturas.length).toBe(3);
    expect(r.origen).toEqual({ nativo: true, texto: "escaneo nativo BLE · Mac" });
    const wifi = r.fuentes.find((f) => f.id === "wifi-nativo")!;
    expect(wifi.estado).toBe("no-disponible");
    expect(wifi.motivo).toContain("no trae radio_escaneo");
  });

  test("sin nada: ninguna lectura y el rótulo pide abrir la app", () => {
    const r = juntarLecturasConNativo({ ...base, senalesEstado: "sin-sesion", nativo: { escaneo: null, estadoBle: null, enApp: false, motivo: null } }, T);
    expect(r.lecturas).toEqual([]);
    expect(r.origen).toEqual({ nativo: false, texto: SIN_ESCANEO_NATIVO });
    expect(SIN_ESCANEO_NATIVO).toBe("sin escaneo nativo en este medio: abre la app de StarSeed OS");
    expect(r.fuentes.map((f) => f.id)).toEqual(["wifi-nativo", "ble-nativo", "wifi-sistema", "senales-publicadas"]);
  });

  test("rotuloOrigenDatos con señales de la malla solas", () => {
    expect(rotuloOrigenDatos({ wifiNativo: null, bleNativo: null, wifiSistema: false, senales: true })).toEqual({ nativo: false, texto: `señales publicadas por la malla · ${SIN_ESCANEO_NATIVO}` });
  });
});
