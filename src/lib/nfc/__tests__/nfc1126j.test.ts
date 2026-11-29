import { describe, it, expect } from "vitest";
import {
  TIPOS_APARATO,
  PERFIL_AUDIO_NOMBRES,
  ACCIONES_APARATO,
  preferenciasAparatoPorDefecto,
  decisionAparato,
  aparatosDisponibles,
  parsearRegistroNdef,
  actualizarPreferencias,
  type TipoAparato,
  type PerfilAudio,
  type PreferenciasAparato,
  type RegistroBluetoothOob,
  type RegistroNdefOob,
} from "../aparatos-personales";

const crearOob = (direccion: string, nombre = "Test Device"): RegistroBluetoothOob => ({
  direccion,
  nombre,
});

describe("NFC1126J · tipos y constantes", () => {
  it("expone los tres tipos de aparato personal", () => {
    expect(TIPOS_APARATO).toEqual(["auriculares", "bocina", "wearable"]);
  });

  it("expone los siete tipos de acción de aparato", () => {
    expect(ACCIONES_APARATO).toHaveLength(7);
    expect([...ACCIONES_APARATO]).toContain("conectar_solo");
    expect([...ACCIONES_APARATO]).toContain("preguntar");
    expect([...ACCIONES_APARATO]).toContain("perfil_audio");
    expect([...ACCIONES_APARATO]).toContain("volumen_inicial");
    expect([...ACCIONES_APARATO]).toContain("personal");
    expect([...ACCIONES_APARATO]).toContain("compartido");
    expect([...ACCIONES_APARATO]).toContain("publico");
  });

  it("expone los seis perfiles de audio con nombres", () => {
    expect(Object.keys(PERFIL_AUDIO_NOMBRES)).toHaveLength(6);
    expect(PERFIL_AUDIO_NOMBRES.normal).toBe("Normal");
    expect(PERFIL_AUDIO_NOMBRES.high).toBe("Alto");
    expect(PERFIL_AUDIO_NOMBRES.low).toBe("Bajo");
    expect(PERFIL_AUDIO_NOMBRES.bass).toBe("Graves");
    expect(PERFIL_AUDIO_NOMBRES.treble).toBe("Aguas");
    expect(PERFIL_AUDIO_NOMBRES.custom).toBe("Personalizado");
  });
});

describe("NFC1126J · preferencias por tipo de aparato", () => {
  it("preferencias por defecto para auriculares", () => {
    const prefs = preferenciasAparatoPorDefecto("auriculares");
    expect(prefs.tipo).toBe("auriculares");
    expect(prefs.modoConexion).toBe("preguntar");
    expect(prefs.perfilAudio).toBe("normal");
    expect(prefs.volumenInicial).toBe(0.7);
    expect(prefs.privacidad).toBe("compartido");
  });

  it("preferencias por defecto para bocina", () => {
    const prefs = preferenciasAparatoPorDefecto("bocina");
    expect(prefs.tipo).toBe("bocina");
    expect(prefs.volumenInicial).toBe(0.8);
    expect(prefs.privacidad).toBe("publico");
  });

  it("preferencias por defecto para wearable", () => {
    const prefs = preferenciasAparatoPorDefecto("wearable");
    expect(prefs.tipo).toBe("wearable");
    expect(prefs.modoConexion).toBe("solo");
    expect(prefs.volumenInicial).toBe(0.6);
    expect(prefs.privacidad).toBe("personal");
  });
});

describe("NFC1126J · parsing de registros NDEF OOB", () => {
  it("parsea dirección MAC Bluetooth válida", () => {
    const oob = crearOob("00:1A:2B:3C:4D:5E");
    const json = JSON.stringify(oob);
    const bytes = new TextEncoder().encode(json);
    const r = parsearRegistroNdef(bytes, "nfc");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.registro.oob.direccion).toBe("00:1A:2B:3C:4D:5E");
      expect(r.registro.tipo).toBe("auriculares");
    }
  });

  it("parsea ID BLE de 32 caracteres", () => {
    const oob = crearOob("001A2B3C4D5E6F708192A3B4C5D6E7F8");
    const json = JSON.stringify(oob);
    const bytes = new TextEncoder().encode(json);
    const r = parsearRegistroNdef(bytes, "nfc");
    expect(r.ok).toBe(true);
  });

  it("parsea dirección BLE con nombre", () => {
    const oob = crearOob("001A2B3C4D5E6F708192A3B4C5D6E7F8", "MyWearable");
    const json = JSON.stringify(oob);
    const bytes = new TextEncoder().encode(json);
    const r = parsearRegistroNdef(bytes, "nfc");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.registro.oob.nombre).toBe("MyWearable");
    }
  });

  it("rechaza bytes vacíos", () => {
    expect(parsearRegistroNdef(new Uint8Array(0), "nfc").ok).toBe(false);
  });

  it("rechaza bytes demasiado grandes", () => {
    const grande = new Uint8Array(300).fill(65);
    expect(parsearRegistroNdef(grande, "nfc").ok).toBe(false);
  });

  it("rechaza por no ser NFC", () => {
    const oob = crearOob("00:1A:2B:3C:4D:5E");
    const json = JSON.stringify(oob);
    const bytes = new TextEncoder().encode(json);
    expect(parsearRegistroNdef(bytes, "ble").ok).toBe(false);
  });

  it("rechaza dirección Bluetooth inválida", () => {
    const oob = crearOob("invalid-mac-address");
    const json = JSON.stringify(oob);
    const bytes = new TextEncoder().encode(json);
    expect(parsearRegistroNdef(bytes, "nfc").ok).toBe(false);
  });

  it("detecta auriculares como tipo cuando la dirección es MAC corta (17 chars)", () => {
    const oob = crearOob("00:1A:2B:3C:4D:5E");
    const json = JSON.stringify(oob);
    const bytes = new TextEncoder().encode(json);
    const r = parsearRegistroNdef(bytes, "nfc");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.registro.tipo).toBe("auriculares");
    }
  });

  it("detecta bocina como tipo cuando la dirección es larga (BLE ID)", () => {
    const oob = crearOob("001A2B3C4D5E6F708192A3B4C5D6E7F8");
    const json = JSON.stringify(oob);
    const bytes = new TextEncoder().encode(json);
    const r = parsearRegistroNdef(bytes, "nfc");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.registro.tipo).toBe("bocina");
    }
  });
});

describe("NFC1126J · decisión de emparejamiento", () => {
  const crearRegistroTest = (tipo: TipoAparato, oob: RegistroBluetoothOob): RegistroNdefOob => ({
    tipo,
    oob,
    ofertas: [],
    capacidades: {
      bluetoothLe: true,
      bluetoothEdr: tipo === "bocina",
      wifiDirect: false,
      mic: tipo === "auriculares" || tipo === "wearable",
      altavoces: tipo === "bocina" ? 2 : 1,
    },
  });

  it("no muestra auriculares con privacidad pública", () => {
    const registro = crearRegistroTest("auriculares", crearOob("00:1A:2B:3C:4D:5E"));
    const prefs: PreferenciasAparato = {
      tipo: "auriculares",
      modoConexion: "preguntar",
      perfilAudio: "normal",
      volumenInicial: 0.7,
      privacidad: "publico",
      automaticas: [],
    };
    const dec = decisionAparato(registro, prefs, false);
    expect(dec.mostrar).toBe(false);
  });

  it("muestra auriculares con privacidad compartida o personal", () => {
    const registro = crearRegistroTest("auriculares", crearOob("00:1A:2B:3C:4D:5E"));

    const compartido = decisionAparato(registro, { ...preferenciasAparatoPorDefecto("auriculares"), privacidad: "compartido" }, false);
    expect(compartido.mostrar).toBe(true);

    const personal = decisionAparato(registro, { ...preferenciasAparatoPorDefecto("auriculares"), privacidad: "personal" }, false);
    expect(personal.mostrar).toBe(true);
  });

  it("ofrece anadir_contacto con misma cuenta", () => {
    const registro = crearRegistroTest("auriculares", crearOob("00:1A:2B:3C:4D:5E"));
    const prefs = preferenciasAparatoPorDefecto("auriculares");

    const dec = decisionAparato(registro, prefs, true);
    expect(dec.ofrecidas).toContain("anadir_contacto");
  });

  it("solo automatiza con mis propia cuenta", () => {
    const registro = crearRegistroTest("auriculares", crearOob("00:1A:2B:3C:4D:5E"));
    const prefs: PreferenciasAparato = {
      ...preferenciasAparatoPorDefecto("auriculares"),
      automaticas: ["anadir_contacto"],
    };

    const decPropia = decisionAparato(registro, prefs, true);
    expect(decPropia.automaticas).toContain("anadir_contacto");

    const decAjena = decisionAparato(registro, prefs, false);
    expect(decAjena.automaticas).not.toContain("anadir_contacto");
  });

  it("recomienda perfil de audio y volumen según preferencias", () => {
    const registro = crearRegistroTest("auriculares", crearOob("00:1A:2B:3C:4D:5E"));
    const prefs: PreferenciasAparato = {
      ...preferenciasAparatoPorDefecto("auriculares"),
      perfilAudio: "bass",
      volumenInicial: 0.5,
    };

    const dec = decisionAparato(registro, prefs, false);
    expect(dec.perfilRecomendado).toBe("bass");
    expect(dec.volumenRecomendado).toBe(0.5);
  });
});

describe("NFC1126J · aparatos disponibles", () => {
  const crearRegistroTest = (tipo: TipoAparato, oob: RegistroBluetoothOob): RegistroNdefOob => ({
    tipo,
    oob,
    ofertas: [],
    capacidades: {
      bluetoothLe: true,
      bluetoothEdr: tipo === "bocina",
      wifiDirect: false,
      mic: tipo === "auriculares" || tipo === "wearable",
      altavoces: tipo === "bocina" ? 2 : 1,
    },
  });

  const oob1 = crearOob("00:1A:2B:3C:4D:5E");
  const oob2 = crearOob("AA:BB:CC:DD:EE:FF");
  const registros = [
    crearRegistroTest("auriculares", oob1),
    crearRegistroTest("bocina", oob2),
  ];

  it("filtra por tipo de aparato", () => {
    const dis = aparatosDisponibles(registros, {}, false, "auriculares");
    expect(dis).toHaveLength(1);
    expect(dis[0].aparato.tipo).toBe("auriculares");
  });

  it("oculta aparatos con privacidad pública cuando no es propia cuenta", () => {
    const prefs: Record<string, PreferenciasAparato> = {
      [oob2.direccion]: { ...preferenciasAparatoPorDefecto("bocina"), privacidad: "publico" },
    };
    const dis = aparatosDisponibles(registros, prefs, false);
    expect(dis.find((d) => d.aparato.oob.direccion === oob2.direccion)).toBeUndefined();
  });

  it("muestra todos los aparatos con privacidad compartida", () => {
    const prefs: Record<string, PreferenciasAparato> = {
      [oob2.direccion]: { ...preferenciasAparatoPorDefecto("bocina"), privacidad: "compartido" },
    };
    const dis = aparatosDisponibles(registros, prefs, false);
    expect(dis).toHaveLength(2);
  });

  it("actualiza preferencias por aparato", () => {
    const prefs = preferenciasAparatoPorDefecto("auriculares");
    const actualizados = actualizarPreferencias(prefs, { volumenInicial: 0.9 });
    expect(actualizados.volumenInicial).toBe(0.9);
    expect(actualizados.perfilAudio).toBe("normal");

    const conPrivacidad = actualizarPreferencias(prefs, { privacidad: "personal" });
    expect(conPrivacidad.privacidad).toBe("personal");
    expect(conPrivacidad.automaticas).toEqual([]);
  });
});