import { describe, it, expect } from "vitest";
import {
  TIPO_MIME_OOB_EP,
  TIPO_MIME_OOB_LE,
  VOLUMEN_INICIAL,
  TIPOS_APARATO,
  ALCANCES,
  PERFILES_AUDIO,
  POLITICAS_CONEXION,
  CAPACIDADES_WEARABLE,
  normalizarDireccion,
  tipoAparatoSegunClase,
  analizarOob,
  analizarNdefEmparejamiento,
  aparatoPorDefecto,
  preferenciasAparatosPorDefecto,
  registrarAparato,
  actualizarAparato,
  quitarAparato,
  leerPreferenciasAparatos,
  decidirConexion,
  capacidadesWearable,
  decidirAudifonos,
  type AparatoEmparejado,
  type PreferenciasAparatos,
} from "../aparatos-personales";

const DIR = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66];
const DIR_TEXTO = "11:22:33:44:55:66";

function cuerpoEp(clase?: number, relleno = 0): Uint8Array {
  const n = (clase === undefined ? 8 : 11) + relleno;
  const b = new Uint8Array(n);
  b[0] = n & 0xff;
  b[1] = (n >> 8) & 0xff;
  b.set([...DIR].reverse(), 2);
  if (clase !== undefined) {
    b[8] = clase & 0xff;
    b[9] = (clase >> 8) & 0xff;
    b[10] = (clase >> 16) & 0xff;
  }
  return b;
}

function cuerpoLe(rol?: number): Uint8Array {
  const n = rol === undefined ? 8 : 9;
  const b = new Uint8Array(n);
  b[0] = n;
  b[1] = 0;
  b.set([...DIR].reverse(), 2);
  if (rol !== undefined) b[8] = rol;
  return b;
}

function ndef(tipo: string, cuerpo: Uint8Array): Uint8Array {
  const t = new TextEncoder().encode(tipo);
  const corto = cuerpo.length <= 255;
  const cab = corto
    ? [0xd2, t.length, cuerpo.length]
    : [0xc2, t.length, (cuerpo.length >>> 24) & 0xff, (cuerpo.length >>> 16) & 0xff, (cuerpo.length >>> 8) & 0xff, cuerpo.length & 0xff];
  const out = new Uint8Array(cab.length + t.length + cuerpo.length);
  out.set(cab, 0);
  out.set(t, cab.length);
  out.set(cuerpo, cab.length + t.length);
  return out;
}

const aparato = (o: Partial<AparatoEmparejado> = {}): AparatoEmparejado => ({
  ...aparatoPorDefecto(DIR_TEXTO, "audifonos"),
  ...o,
});

const prefsCon = (a: AparatoEmparejado): PreferenciasAparatos => registrarAparato(preferenciasAparatosPorDefecto(), a);

describe("NFC1126J · constantes", () => {
  it("expone los tipos MIME OOB, tipos, alcances, perfiles y políticas", () => {
    expect(TIPO_MIME_OOB_EP).toBe("application/vnd.bluetooth.ep.oob");
    expect(TIPO_MIME_OOB_LE).toBe("application/vnd.bluetooth.le.oob");
    expect(TIPOS_APARATO).toEqual(["audifonos", "bocina", "wearable", "otro"]);
    expect(ALCANCES).toEqual(["personal", "compartido", "publico"]);
    expect(PERFILES_AUDIO).toEqual(["musica", "llamadas", "ambos"]);
    expect(POLITICAS_CONEXION).toEqual(["conectar_solo", "preguntar"]);
    expect(CAPACIDADES_WEARABLE).toContain("pulso");
    expect(VOLUMEN_INICIAL).toBeGreaterThan(0);
    expect(VOLUMEN_INICIAL).toBeLessThanOrEqual(1);
  });
});

describe("NFC1126J · análisis del registro NDEF de emparejamiento (OOB)", () => {
  it("lee un OOB clásico con clase de dispositivo y devuelve la dirección al derecho", () => {
    const r = analizarNdefEmparejamiento(ndef(TIPO_MIME_OOB_EP, cuerpoEp(0x0418)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.oob).toEqual({ tipo: "ep", direccion: DIR_TEXTO, clase: 0x0418 });
  });

  it("lee un OOB de Bluetooth LE con su rol", () => {
    const r = analizarNdefEmparejamiento(ndef(TIPO_MIME_OOB_LE, cuerpoLe(0x03)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.oob.tipo).toBe("le");
    expect(r.oob.direccion).toBe(DIR_TEXTO);
    expect(r.oob.rolLe).toBe(0x03);
  });

  it("acepta un registro largo (sin SR) y datos extra opcionales", () => {
    const r = analizarNdefEmparejamiento(ndef(TIPO_MIME_OOB_EP, cuerpoEp(undefined, 300)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.oob.direccion).toBe(DIR_TEXTO);
  });

  it("el cuerpo OOB directo también se analiza y rechaza longitudes imposibles", () => {
    expect(analizarOob("ep", cuerpoEp()).ok).toBe(true);
    expect(analizarOob("le", cuerpoLe()).ok).toBe(true);
    expect(analizarOob("ep", new Uint8Array(4)).ok).toBe(false);
    const malo = cuerpoEp();
    malo[0] = 99;
    expect(analizarOob("ep", malo).ok).toBe(false);
  });

  it("rechaza TNF que no es MIME, registros múltiples, longitudes y direcciones vacías", () => {
    const base = ndef(TIPO_MIME_OOB_EP, cuerpoEp());
    const tnf = new Uint8Array(base);
    tnf[0] = 0xd1;
    expect(analizarNdefEmparejamiento(tnf).ok).toBe(false);

    const multi = new Uint8Array(base);
    multi[0] = 0x12;
    expect(analizarNdefEmparejamiento(multi).ok).toBe(false);

    expect(analizarNdefEmparejamiento(base.subarray(0, 5)).ok).toBe(false);

    const largos = new Uint8Array(base);
    largos[2] = largos[2] + 1;
    expect(analizarNdefEmparejamiento(largos).ok).toBe(false);

    const vacia = cuerpoEp();
    vacia.fill(0, 2, 8);
    expect(analizarOob("ep", vacia).ok).toBe(false);
  });

  it("rechaza un MIME que no es de emparejamiento", () => {
    const r = analizarNdefEmparejamiento(ndef("application/vnd.starseed.neurona", cuerpoEp()));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toBe("tipo OOB ajeno");
  });
});

describe("NFC1126J · dirección y clase de dispositivo", () => {
  it("normaliza mayúsculas y guiones; rechaza lo que no es una MAC", () => {
    expect(normalizarDireccion("aa-bb-cc-dd-ee-ff")).toBe("AA:BB:CC:DD:EE:FF");
    expect(normalizarDireccion(" 11:22:33:44:55:66 ")).toBe(DIR_TEXTO);
    expect(normalizarDireccion("11:22:33:44:55")).toBeNull();
    expect(normalizarDireccion("GG:22:33:44:55:66")).toBeNull();
    expect(normalizarDireccion("")).toBeNull();
  });

  it("deduce audífonos, bocina y wearable de la clase Bluetooth", () => {
    expect(tipoAparatoSegunClase(0x0418)).toBe("audifonos");
    expect(tipoAparatoSegunClase(0x0408)).toBe("audifonos");
    expect(tipoAparatoSegunClase(0x0430)).toBe("bocina");
    expect(tipoAparatoSegunClase(0x0700)).toBe("wearable");
    expect(tipoAparatoSegunClase(0x0100)).toBe("otro");
    expect(tipoAparatoSegunClase(undefined)).toBe("otro");
    expect(tipoAparatoSegunClase(-1)).toBe("otro");
  });
});

describe("NFC1126J · preferencias por aparato", () => {
  it("el aparato por defecto pregunta, es privado y usa perfil completo", () => {
    expect(aparatoPorDefecto(DIR_TEXTO)).toEqual({
      direccion: DIR_TEXTO,
      tipo: "otro",
      conexion: "preguntar",
      perfilAudio: "ambos",
      volumen: VOLUMEN_INICIAL,
      alcance: "personal",
    });
    expect(preferenciasAparatosPorDefecto()).toEqual({ version: 1, aparatos: {} });
  });

  it("registra, actualiza y quita un aparato normalizando la dirección", () => {
    const p = prefsCon(aparato({ direccion: "11-22-33-44-55-66" }));
    expect(Object.keys(p.aparatos)).toEqual([DIR_TEXTO]);
    const conVolumen = actualizarAparato(p, DIR_TEXTO, { conexion: "conectar_solo", volumen: 2 });
    expect(conVolumen.aparatos[DIR_TEXTO].conexion).toBe("conectar_solo");
    expect(conVolumen.aparatos[DIR_TEXTO].volumen).toBe(1);
    const sin = quitarAparato(conVolumen, DIR_TEXTO);
    expect(sin.aparatos[DIR_TEXTO]).toBeUndefined();
    expect(quitarAparato(sin, DIR_TEXTO)).toBe(sin);
  });

  it("conserva el nombre previo al volver a registrar el mismo aparato", () => {
    const p = prefsCon(aparato({ nombre: "Mis audífonos" }));
    const otro = registrarAparato(p, aparato({ tipo: "wearable" }));
    expect(otro.aparatos[DIR_TEXTO].nombre).toBe("Mis audífonos");
    expect(otro.aparatos[DIR_TEXTO].tipo).toBe("wearable");
  });

  it("lee lo guardado y cae a fábrica con datos raros, sin lanzar", () => {
    const p = prefsCon(aparato({ conexion: "conectar_solo" }));
    expect(leerPreferenciasAparatos(JSON.stringify(p))).toEqual(p);
    expect(leerPreferenciasAparatos("{")).toEqual(preferenciasAparatosPorDefecto());
    expect(leerPreferenciasAparatos(JSON.stringify({ version: 2, aparatos: {} }))).toEqual(preferenciasAparatosPorDefecto());
    const sucio = leerPreferenciasAparatos(
      JSON.stringify({ version: 1, aparatos: { [DIR_TEXTO]: { tipo: "raro", volumen: -3 }, "no-mac": { tipo: "bocina" } } }),
    );
    expect(Object.keys(sucio.aparatos)).toEqual([DIR_TEXTO]);
    expect(sucio.aparatos[DIR_TEXTO].tipo).toBe("otro");
    expect(sucio.aparatos[DIR_TEXTO].volumen).toBe(0);
  });
});

describe("NFC1126J · decisión de conexión con un aparato", () => {
  const base = aparato();
  it("sin el aparato a mano no se hace nada", () => {
    expect(decidirConexion(base, { mismaCuenta: true, esContacto: true, disponible: false }))
      .toEqual({ accion: "nada", motivo: "no_disponible" });
  });

  it("con la misma cuenta: conectar solo o preguntar según la preferencia", () => {
    expect(decidirConexion(aparato({ conexion: "conectar_solo", volumen: 0.4 }), { mismaCuenta: true, esContacto: false, disponible: true }))
      .toEqual({ accion: "conectar", perfilAudio: "ambos", volumen: 0.4 });
    expect(decidirConexion(base, { mismaCuenta: true, esContacto: false, disponible: true }))
      .toEqual({ accion: "preguntar", motivo: "preferencia" });
  });

  it("con otra cuenta: personal nunca, compartido solo a contactos, público automático", () => {
    const otra = { mismaCuenta: false, disponible: true };
    expect(decidirConexion(aparato({ alcance: "personal" }), { ...otra, esContacto: true }))
      .toEqual({ accion: "nada", motivo: "privado" });
    expect(decidirConexion(aparato({ alcance: "compartido" }), { ...otra, esContacto: false }))
      .toEqual({ accion: "nada", motivo: "privado" });
    expect(decidirConexion(aparato({ alcance: "compartido" }), { ...otra, esContacto: true }))
      .toEqual({ accion: "preguntar", motivo: "otra_cuenta" });
    expect(decidirConexion(aparato({ alcance: "compartido", conexion: "conectar_solo" }), { ...otra, esContacto: true }))
      .toEqual({ accion: "conectar", perfilAudio: "ambos", volumen: VOLUMEN_INICIAL });
    expect(decidirConexion(aparato({ alcance: "publico" }), { ...otra, esContacto: false }))
      .toEqual({ accion: "conectar", perfilAudio: "ambos", volumen: VOLUMEN_INICIAL });
  });
});

describe("NFC1126J · wearables como capacidad con permiso", () => {
  const wearable = aparato({ tipo: "wearable" });
  it("solo un wearable entrega capacidades, y solo con permiso concedido", () => {
    expect(capacidadesWearable(aparato({ tipo: "audifonos" }), { capacidades: ["pulso"], permiso: "concedido" }))
      .toEqual({ capacidades: [], pedirPermiso: false });
    expect(capacidadesWearable(wearable, { capacidades: ["pulso", "pasos"], permiso: "concedido" }))
      .toEqual({ capacidades: ["pulso", "pasos"], pedirPermiso: false });
    expect(capacidadesWearable(wearable, { capacidades: ["pulso", "pasos"], permiso: "pedir" }))
      .toEqual({ capacidades: [], pedirPermiso: true });
    expect(capacidadesWearable(wearable, { capacidades: ["pulso"], permiso: "denegado" }))
      .toEqual({ capacidades: [], pedirPermiso: false });
  });

  it("descarta capacidades desconocidas y respeta el orden del catálogo", () => {
    const r = capacidadesWearable(wearable, { capacidades: ["botones", "pulso", "pulso"], permiso: "concedido" });
    expect(r.capacidades).toEqual(["pulso", "botones"]);
  });

  it("si no expone nada, no se pide permiso", () => {
    expect(capacidadesWearable(wearable, { capacidades: [], permiso: "pedir" }))
      .toEqual({ capacidades: [], pedirPermiso: false });
  });
});

describe("NFC1126J · audífonos que se acercan a una neurona que suena", () => {
  const base = {
    mismaCuenta: true,
    suena: true,
    privado: false,
    compartible: false,
    mallaDisponible: true,
    btDirecto: true,
  };
  it("si no suena, nada; lo privado sin compartir solo bloquea a otra cuenta", () => {
    expect(decidirAudifonos({ ...base, suena: false })).toEqual({ accion: "nada", motivo: "no_suena" });
    expect(decidirAudifonos({ ...base, mismaCuenta: false, privado: true }))
      .toEqual({ accion: "nada", motivo: "privado" });
    expect(decidirAudifonos({ ...base, privado: true })).toEqual({ accion: "conectar", via: "bt_directo" });
  });

  it("con la misma cuenta se conecta, prefiriendo Bluetooth directo y cayendo a la malla", () => {
    expect(decidirAudifonos(base)).toEqual({ accion: "conectar", via: "bt_directo" });
    expect(decidirAudifonos({ ...base, btDirecto: false })).toEqual({ accion: "conectar", via: "malla" });
    expect(decidirAudifonos({ ...base, btDirecto: false, mallaDisponible: false }))
      .toEqual({ accion: "nada", motivo: "sin_via" });
  });

  it("lo privado marcado como compartible se ofrece a otra cuenta", () => {
    expect(decidirAudifonos({ ...base, mismaCuenta: false, privado: true, compartible: true }))
      .toEqual({ accion: "solicitar", motivo: "otra_cuenta" });
  });

  it("con otra cuenta pide permiso y, al concederlo, prefiere la malla al Bluetooth directo", () => {
    expect(decidirAudifonos({ ...base, mismaCuenta: false }))
      .toEqual({ accion: "solicitar", motivo: "otra_cuenta" });
    expect(decidirAudifonos({ ...base, mismaCuenta: false, respuestaPrevia: "siempre" }))
      .toEqual({ accion: "conectar", via: "malla" });
    expect(decidirAudifonos({ ...base, mismaCuenta: false, mallaDisponible: false, respuestaPrevia: "siempre" }))
      .toEqual({ accion: "conectar", via: "bt_directo" });
    expect(decidirAudifonos({ ...base, mismaCuenta: false, mallaDisponible: false, btDirecto: false, respuestaPrevia: "siempre" }))
      .toEqual({ accion: "nada", motivo: "sin_via" });
  });

  it("la respuesta del dueño manda: una vez y siempre conectan, nunca bloquea", () => {
    const ajena = { ...base, mismaCuenta: false };
    expect(decidirAudifonos({ ...ajena, respuestaPrevia: "nunca" }))
      .toEqual({ accion: "nada", motivo: "nunca" });
    expect(decidirAudifonos({ ...ajena, respuestaPrevia: "siempre" }))
      .toEqual({ accion: "conectar", via: "malla" });
    expect(decidirAudifonos({ ...ajena, respuestaPrevia: "una_vez" }))
      .toEqual({ accion: "conectar", via: "malla" });
  });
});
