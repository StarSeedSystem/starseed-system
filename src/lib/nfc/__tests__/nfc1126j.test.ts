import { describe, it, expect } from "vitest";
import {
  TIPO_MIME_BLUETOOTH_OOB,
  TIPO_MIME_BLUETOOTH_LE_OOB,
  tipoOobValido,
  parsearOobBluetooth,
  parsearOobBluetoothLe,
  type RegistroOobBluetooth,
  type RegistroOobBluetoothLe,
  type PreferenciasAparato,
  tipoAparatoValido,
  accesoValido,
  resolverAcceso,
  type DecisionAparato,
  decidirAparato,
  type EntradaAparato,
} from "../aparatos-personales";

describe("aparatos-personales · tipos MIME OOB", () => {
  it("define los dos tipos MIME estándar de Bluetooth OOB", () => {
    expect(TIPO_MIME_BLUETOOTH_OOB).toBe("application/vnd.bluetooth.ep.oob");
    expect(TIPO_MIME_BLUETOOTH_LE_OOB).toBe("application/vnd.bluetooth.le.oob");
  });
  it("tipoOobValido acepta solo los dos tipos oficiales", () => {
    expect(tipoOobValido(TIPO_MIME_BLUETOOTH_OOB)).toBe(true);
    expect(tipoOobValido(TIPO_MIME_BLUETOOTH_LE_OOB)).toBe(true);
    expect(tipoOobValido("application/vnd.bluetooth.ep.oob")).toBe(true);
    expect(tipoOobValido("application/vnd.bluetooth.le.oob")).toBe(true);
    expect(tipoOobValido("application/vnd.starseed.neurona")).toBe(false);
    expect(tipoOobValido("text/plain")).toBe(false);
  });
});

describe("aparatos-personales · parseo OOB clásico", () => {
  const dirValida = "aa:bb:cc:dd:ee:ff".repeat(1);
  const oobMinimo = new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 0x00]); // 6 bytes dir + 1 byte role
  it("parsea dirección y rol mínimos", () => {
    const r = parsearOobBluetooth(oobMinimo);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.direccion).toBe("aa:bb:cc:dd:ee:ff");
      expect(r.rol).toBe("periferico");
    }
  });
  it("rechaza datos demasiado cortos", () => {
    expect(parsearOobBluetooth(new Uint8Array([0xaa, 0xbb])).ok).toBe(false);
  });
  it("acepta TK opcional (16 bytes) para emparejamiento seguro", () => {
    const conTk = new Uint8Array([...oobMinimo, ...new Uint8Array(16).fill(0x42)]);
    const r = parsearOobBluetooth(conTk);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.tk).toBeDefined();
  });
});

describe("aparatos-personales · parseo OOB LE", () => {
  const dirValida = "aa:bb:cc:dd:ee:ff".repeat(1);
  const oobLeMinimo = new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd, 0xee, 0xff, 0x00, 0x00]); // dir + role + address type
  it("parsea dirección, rol y tipo de dirección mínimos", () => {
    const r = parsearOobBluetoothLe(oobLeMinimo);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.direccion).toBe("aa:bb:cc:dd:ee:ff");
      expect(r.rol).toBe("periferico");
      expect(r.tipoDireccion).toBe("publica");
    }
  });
  it("rechaza datos demasiado cortos", () => {
    expect(parsearOobBluetoothLe(new Uint8Array([0xaa, 0xbb])).ok).toBe(false);
  });
  it("acepta TK y flags opcionales", () => {
    const conExtras = new Uint8Array([...oobLeMinimo, ...new Uint8Array(16).fill(0x11), 0x01]);
    const r = parsearOobBluetoothLe(conExtras);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.tk).toBeDefined();
  });
});

describe("aparatos-personales · preferencias por aparato", () => {
  it("define tipos de aparato válidos", () => {
    expect(tipoAparatoValido("audifonos")).toBe(true);
    expect(tipoAparatoValido("bocina")).toBe(true);
    expect(tipoAparatoValido("wearable")).toBe(true);
    expect(tipoAparatoValido("otro")).toBe(false);
  });
  it("define accesos válidos", () => {
    expect(accesoValido("personal")).toBe(true);
    expect(accesoValido("compartido")).toBe(true);
    expect(accesoValido("publico")).toBe(true);
    expect(accesoValido("privado")).toBe(false);
  });
  it("resolverAcceso: personal solo deja pasar a mis neuronas", () => {
    expect(resolverAcceso("personal", "misma_cuenta")).toBe(true);
    expect(resolverAcceso("personal", "cuenta_reconocida")).toBe(false);
    expect(resolverAcceso("personal", "cuenta_nueva")).toBe(false);
  });
  it("resolverAcceso: compartido deja pasar a mis neuronas y contactos", () => {
    expect(resolverAcceso("compartido", "misma_cuenta")).toBe(true);
    expect(resolverAcceso("compartido", "cuenta_reconocida")).toBe(true);
    expect(resolverAcceso("compartido", "cuenta_nueva")).toBe(false);
  });
  it("resolverAcceso: público deja pasar a todos", () => {
    expect(resolverAcceso("publico", "misma_cuenta")).toBe(true);
    expect(resolverAcceso("publico", "cuenta_reconocida")).toBe(true);
    expect(resolverAcceso("publico", "cuenta_nueva")).toBe(true);
  });
});

describe("aparatos-personales · decisión de aparato", () => {
  const baseOob: RegistroOobBluetoothLe = {
    tipoMime: TIPO_MIME_BLUETOOTH_LE_OOB,
    direccion: "aa:bb:cc:dd:ee:ff",
    rol: "periferico",
    tipoDireccion: "publica",
  };
  const entradaBase: EntradaAparato = {
    oob: baseOob,
    tipoAparato: "audifonos",
    prefsAparato: {
      tipo: "audifonos",
      acceso: "personal",
      conectar: "preguntar",
      perfilAudio: "a2dp",
      volumenInicial: 50,
    },
    relacion: "etiqueta",
    neuronaSuena: false,
    audioPrivado: false,
  };
  it("etiqueta con preferencia 'preguntar' → decision pedir", () => {
    const d = decidirAparato(entradaBase);
    expect(d.accion).toBe("pedir");
    expect(d.motivo).toBe("preferencia_preguntar");
  });
  it("etiqueta con preferencia 'conectar' y acceso personal → conectar si misma cuenta", () => {
    const d = decidirAparato({ ...entradaBase, prefsAparato: { ...entradaBase.prefsAparato, conectar: "conectar" }, relacion: "misma_cuenta" });
    expect(d.accion).toBe("conectar");
  });
  it("etiqueta con acceso personal y cuenta ajena → denegar", () => {
    const d = decidirAparato({ ...entradaBase, prefsAparato: { ...entradaBase.prefsAparato, conectar: "conectar", acceso: "personal" }, relacion: "cuenta_nueva" });
    expect(d.accion).toBe("denegar");
    expect(d.motivo).toBe("acceso_personal_cuenta_ajena");
  });
  it("audífonos cerca de neurona que suena (misma cuenta) → conectar a lo que suena", () => {
    const d = decidirAparato({ ...entradaBase, neuronaSuena: true, relacion: "misma_cuenta" });
    expect(d.accion).toBe("conectar_a_reproduccion");
    expect(d.detalle).toContain("reproducción");
  });
  it("audífonos cerca de neurona que suena (cuenta ajena, audio no privado) → pedir al dueño", () => {
    const d = decidirAparato({ ...entradaBase, neuronaSuena: true, relacion: "cuenta_nueva", audioPrivado: false });
    expect(d.accion).toBe("pedir_al_dueno");
    expect(d.detalle).toContain("dueño");
  });
  it("audífonos cerca de neurona que suena (audio privado) → denegar", () => {
    const d = decidirAparato({ ...entradaBase, neuronaSuena: true, relacion: "cuenta_nueva", audioPrivado: true });
    expect(d.accion).toBe("denegar");
    expect(d.motivo).toBe("audio_privado");
  });
  it("wearable ofrece capacidades con permiso explícito", () => {
    const d = decidirAparato({ ...entradaBase, tipoAparato: "wearable", prefsAparato: { ...entradaBase.prefsAparato, tipo: "wearable" } });
    expect(d.accion).toBe("ofrecer_capacidades");
    expect(d.capacidades).toBeDefined();
  });
});