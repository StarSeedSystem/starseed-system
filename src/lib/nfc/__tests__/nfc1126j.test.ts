import { describe, expect, it } from "vitest";
import {
  analizarNdef,
  analizarOob,
  capacidadesWearable,
  decidirAudioCercano,
  decidirConexion,
  guardarPreferencia,
  normalizarDireccion,
  preferenciasAparatoPorDefecto,
  preferenciasAparatosPorDefecto,
  quitarPreferencia,
  resolverPreferenciasAparato,
  type AparatoOob,
  type ContextoUso,
  type PreferenciasAparato,
} from "../aparatos-personales";

const EP = "application/vnd.bluetooth.ep.oob";
const LE = "application/vnd.bluetooth.le.oob";
const MAC = "AA:BB:CC:DD:EE:FF";
const MAC_LE = [0xff, 0xee, 0xdd, 0xcc, 0xbb, 0xaa];

function ndef(tipo: string, cuerpo: number[]): Uint8Array {
  const t = new TextEncoder().encode(tipo);
  const corto = cuerpo.length <= 255;
  const cab = corto
    ? [0xd2, t.length, cuerpo.length]
    : [0xc2, t.length, (cuerpo.length >>> 24) & 255, (cuerpo.length >>> 16) & 255, (cuerpo.length >>> 8) & 255, cuerpo.length & 255];
  const salida = new Uint8Array(cab.length + t.length + cuerpo.length);
  salida.set(cab, 0);
  salida.set(t, cab.length);
  salida.set(cuerpo, cab.length + t.length);
  return salida;
}

function oobEp(addr: number[], cod: number, extra: number[] = []): number[] {
  const largo = 11 + extra.length;
  return [(largo >>> 8) & 255, largo & 255, ...addr, cod & 255, (cod >>> 8) & 255, (cod >>> 16) & 255, ...extra];
}

const aparato: AparatoOob = { tipoOob: EP, direccion: MAC, tipoDireccion: "publica", tipo: "audifonos", clase: 0x0418 };
const contexto = (c: Partial<ContextoUso> = {}): ContextoUso => ({ mismaCuenta: false, esContacto: false, lugarPublico: false, ...c });

describe("NFC1126J · análisis NDEF de emparejamiento Bluetooth", () => {
  it("lee un OOB clásico de audífonos y pasa la dirección a formato MAC", () => {
    const r = analizarNdef(ndef(EP, oobEp(MAC_LE, 0x0418)));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aparato.direccion).toBe(MAC);
    expect(r.aparato.tipo).toBe("audifonos");
    expect(r.aparato.tipoDireccion).toBe("publica");
    expect(r.aparato.clase).toBe(0x0418);
  });

  it("distingue una bocina de unos audífonos por la clase de aparato", () => {
    const r = analizarOob(EP, Uint8Array.from(oobEp(MAC_LE, 0x0414)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.aparato.tipo).toBe("bocina");
  });

  it("reconoce un wearable por la clase mayor de dispositivo", () => {
    const r = analizarOob(EP, Uint8Array.from(oobEp(MAC_LE, 0x0700)));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.aparato.tipo).toBe("wearable");
  });

  it("lee un OOB LE con dirección aleatoria, rol y apariencia de reloj", () => {
    const payload = [...MAC_LE, 1, 1, 3, 0x19, 0xc0, 0x00];
    const r = analizarOob(LE, Uint8Array.from(payload));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aparato.direccion).toBe(MAC);
    expect(r.aparato.tipoDireccion).toBe("aleatoria");
    expect(r.aparato.tipo).toBe("wearable");
    expect(r.aparato.apariencia).toBe(0x00c0);
  });

  it("usa el nombre anunciado cuando no hay clase ni apariencia", () => {
    const nombre = new TextEncoder().encode("Auriculares Pro");
    const payload = [...MAC_LE, 0, 1 + nombre.length, 0x09, ...nombre];
    const r = analizarOob(LE, Uint8Array.from(payload));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aparato.nombre).toBe("Auriculares Pro");
    expect(r.aparato.tipo).toBe("audifonos");
  });

  it("acepta un registro NDEF largo (más de 255 bytes de cuerpo)", () => {
    const nombre = new TextEncoder().encode("B".repeat(250));
    const payload = [...MAC_LE, 0, 1 + nombre.length, 0x09, ...nombre];
    const r = analizarNdef(ndef(LE, payload));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.aparato.nombre).toBe("B".repeat(250));
  });

  it("rechaza un MIME que no es de emparejamiento", () => {
    const r = analizarNdef(ndef("application/vnd.starseed.neurona", [1, 2, 3]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo).toContain("ajeno");
  });

  it("rechaza un OOB truncado o con longitud falsa", () => {
    expect(analizarOob(EP, Uint8Array.from([0, 11, 1, 2, 3])).ok).toBe(false);
    expect(analizarOob(EP, Uint8Array.from([0, 30, ...MAC_LE, 0x18, 0x04, 0x00])).ok).toBe(false);
  });

  it("rechaza un mensaje NDEF con varios registros", () => {
    const roto = ndef(EP, oobEp(MAC_LE, 0x0418));
    roto[0] = 0x92;
    expect(analizarNdef(roto).ok).toBe(false);
  });

  it("normaliza direcciones escritas con guiones, dos puntos o sin separadores", () => {
    expect(normalizarDireccion("aa-bb-cc-dd-ee-ff")).toBe(MAC);
    expect(normalizarDireccion("aabbccddeeff")).toBe(MAC);
    expect(normalizarDireccion("no es una mac")).toBeNull();
  });
});

describe("NFC1126J · preferencias por aparato", () => {
  it("empieza en preguntar, alcance personal y sin capacidades concedidas", () => {
    const p = preferenciasAparatoPorDefecto(aparato);
    expect(p.aparatoId).toBe(MAC);
    expect(p.conexion).toBe("preguntar");
    expect(p.alcance).toBe("personal");
    expect(p.perfilAudio).toBe("a2dp");
    expect(p.volumenInicial).toBeGreaterThan(0);
    expect(p.volumenInicial).toBeLessThanOrEqual(1);
    expect(p.capacidadesPermitidas).toEqual([]);
  });

  it("un wearable pide perfil LE Audio por defecto", () => {
    const wearable = { ...aparato, tipo: "wearable" as const };
    expect(preferenciasAparatoPorDefecto(wearable).perfilAudio).toBe("le_audio");
  });

  it("sanea valores raros y acota el volumen a 0–1", () => {
    const base = preferenciasAparatoPorDefecto(aparato);
    const r = resolverPreferenciasAparato({
      ...base,
      conexion: "raro" as PreferenciasAparato["conexion"],
      perfilAudio: "raro" as PreferenciasAparato["perfilAudio"],
      alcance: "raro" as PreferenciasAparato["alcance"],
      volumenInicial: 9,
      capacidadesPermitidas: ["pulso", "pulso", "", "pasos"],
    });
    expect(r.conexion).toBe("preguntar");
    expect(r.perfilAudio).toBe("a2dp");
    expect(r.alcance).toBe("personal");
    expect(r.volumenInicial).toBe(1);
    expect(r.capacidadesPermitidas).toEqual(["pulso", "pasos"]);
    expect(resolverPreferenciasAparato({ ...base, volumenInicial: -3 }).volumenInicial).toBe(0);
    expect(resolverPreferenciasAparato({ ...base, volumenInicial: Number.NaN }).volumenInicial).toBe(base.volumenInicial);
  });

  it("guarda y quita sin mutar la colección original", () => {
    const vacia = preferenciasAparatosPorDefecto();
    const p = preferenciasAparatoPorDefecto(aparato);
    const con = guardarPreferencia(vacia, p);
    expect(vacia.porAparato[MAC]).toBeUndefined();
    expect(con.porAparato[MAC]).toEqual(p);
    const sin = quitarPreferencia(con, MAC);
    expect(sin.porAparato[MAC]).toBeUndefined();
    expect(con.porAparato[MAC]).toEqual(p);
  });

  it("al guardar también sanea lo que llega", () => {
    const p = preferenciasAparatoPorDefecto(aparato);
    const con = guardarPreferencia(preferenciasAparatosPorDefecto(), { ...p, volumenInicial: 5 });
    expect(con.porAparato[MAC].volumenInicial).toBe(1);
  });
});

describe("NFC1126J · decisiones de conexión", () => {
  const prefs = (cambios: Partial<PreferenciasAparato> = {}): PreferenciasAparato => ({
    ...preferenciasAparatoPorDefecto(aparato),
    ...cambios,
  });

  it("con la misma cuenta y «conectar solo» conecta sin preguntar", () => {
    const d = decidirConexion({ aparato, prefs: prefs({ conexion: "conectar_solo" }), contexto: contexto({ mismaCuenta: true }) });
    expect(d).toEqual({ accion: "conectar", automatico: true, perfilAudio: "a2dp", volumen: prefs().volumenInicial });
  });

  it("con la misma cuenta y «preguntar» pregunta antes de conectar", () => {
    const d = decidirConexion({ aparato, prefs: prefs(), contexto: contexto({ mismaCuenta: true }) });
    expect(d).toEqual({ accion: "preguntar", motivo: "preferencia" });
  });

  it("«no conectar» nunca conecta", () => {
    const d = decidirConexion({ aparato, prefs: prefs({ conexion: "no_conectar" }), contexto: contexto({ mismaCuenta: true }) });
    expect(d).toEqual({ accion: "no", motivo: "desactivado" });
  });

  it("un aparato personal no se presta a otra cuenta", () => {
    const d = decidirConexion({ aparato, prefs: prefs({ conexion: "conectar_solo" }), contexto: contexto() });
    expect(d).toEqual({ accion: "no", motivo: "alcance" });
  });

  it("uno compartido conecta a contactos pero no a desconocidos", () => {
    const compartido = prefs({ conexion: "conectar_solo", alcance: "compartido" });
    expect(decidirConexion({ aparato, prefs: compartido, contexto: contexto({ esContacto: true }) }).accion).toBe("conectar");
    expect(decidirConexion({ aparato, prefs: compartido, contexto: contexto() })).toEqual({ accion: "no", motivo: "alcance" });
  });

  it("uno público solo se abre en un lugar público (o a un contacto)", () => {
    const publico = prefs({ conexion: "conectar_solo", alcance: "publico" });
    expect(decidirConexion({ aparato, prefs: publico, contexto: contexto({ lugarPublico: true }) }).accion).toBe("conectar");
    expect(decidirConexion({ aparato, prefs: publico, contexto: contexto({ esContacto: true }) }).accion).toBe("conectar");
    expect(decidirConexion({ aparato, prefs: publico, contexto: contexto() })).toEqual({ accion: "no", motivo: "alcance" });
  });
});

describe("NFC1126J · wearables: capacidades con permiso explícito", () => {
  it("solo concede las capacidades permitidas y pide permiso por las demás", () => {
    const p = { ...preferenciasAparatoPorDefecto({ ...aparato, tipo: "wearable" }), capacidadesPermitidas: ["pulso"] };
    expect(capacidadesWearable(["pulso", "pasos", "boton"], p)).toEqual({ concedidas: ["pulso"], pidenPermiso: ["pasos", "boton"] });
  });

  it("sin permisos no concede nada, aunque el aparato exponga capacidades", () => {
    const p = preferenciasAparatoPorDefecto({ ...aparato, tipo: "wearable" });
    expect(capacidadesWearable(["pulso", "pasos"], p)).toEqual({ concedidas: [], pidenPermiso: ["pulso", "pasos"] });
  });

  it("quita repetidas y vacías sin cambiar el orden", () => {
    const p = { ...preferenciasAparatoPorDefecto({ ...aparato, tipo: "wearable" }), capacidadesPermitidas: ["pasos"] };
    expect(capacidadesWearable(["pulso", "pulso", "", "pasos"], p)).toEqual({ concedidas: ["pasos"], pidenPermiso: ["pulso"] });
  });
});

describe("NFC1126J · audífonos que se acercan a lo que suena", () => {
  const prefs = (cambios: Partial<PreferenciasAparato> = {}): PreferenciasAparato => ({
    ...preferenciasAparatoPorDefecto(aparato),
    conexion: "conectar_solo",
    alcance: "compartido",
    ...cambios,
  });

  it("con la misma cuenta se conectan a lo que suena en local", () => {
    const d = decidirAudioCercano({ aparato, prefs: prefs(), contexto: contexto({ mismaCuenta: true }), suena: true, privado: false });
    expect(d).toEqual({ accion: "conectar", destino: "local", perfilAudio: "a2dp", volumen: prefs().volumenInicial });
  });

  it("nunca conecta a algo marcado como privado, ni con la misma cuenta", () => {
    const d = decidirAudioCercano({ aparato, prefs: prefs(), contexto: contexto({ mismaCuenta: true }), suena: true, privado: true });
    expect(d).toEqual({ accion: "no", motivo: "privado" });
  });

  it("si no suena nada, no hay nada que conectar", () => {
    const d = decidirAudioCercano({ aparato, prefs: prefs(), contexto: contexto({ mismaCuenta: true }), suena: false, privado: false });
    expect(d).toEqual({ accion: "no", motivo: "sin_sonido" });
  });

  it("con otra cuenta y sin decisión del dueño pide permiso una vez", () => {
    const d = decidirAudioCercano({ aparato, prefs: prefs(), contexto: contexto({ esContacto: true }), suena: true, privado: false });
    expect(d).toEqual({ accion: "pedir_al_dueno", motivo: "otra_cuenta" });
  });

  it("el permiso «siempre» y el «una vez» del dueño conectan a su neurona", () => {
    const base = { aparato, prefs: prefs(), contexto: contexto({ esContacto: true }), suena: true, privado: false };
    expect(decidirAudioCercano({ ...base, permisoDueno: "siempre" })).toEqual({ accion: "conectar", destino: "dueno", perfilAudio: "a2dp", volumen: prefs().volumenInicial });
    expect(decidirAudioCercano({ ...base, permisoDueno: "una_vez" }).accion).toBe("conectar");
  });

  it("el permiso «nunca» del dueño bloquea aunque sea contacto", () => {
    const d = decidirAudioCercano({ aparato, prefs: prefs(), contexto: contexto({ esContacto: true }), suena: true, privado: false, permisoDueno: "nunca" });
    expect(d).toEqual({ accion: "no", motivo: "nunca" });
  });

  it("respeta el alcance del aparato y su modo de conexión", () => {
    const base = { aparato, suena: true, privado: false, contexto: contexto() };
    expect(decidirAudioCercano({ ...base, prefs: prefs({ alcance: "personal" }) })).toEqual({ accion: "no", motivo: "alcance" });
    expect(decidirAudioCercano({ ...base, prefs: prefs({ alcance: "compartido" }) })).toEqual({ accion: "no", motivo: "alcance" });
    expect(decidirAudioCercano({ ...base, prefs: prefs({ conexion: "no_conectar" }) })).toEqual({ accion: "no", motivo: "desactivado" });
    expect(decidirAudioCercano({ ...base, prefs: prefs({ conexion: "preguntar" }), contexto: contexto({ esContacto: true }) })).toEqual({ accion: "preguntar", motivo: "preferencia" });
  });

  it("en un lugar público, otra cuenta sin permiso sigue pidiendo al dueño", () => {
    const d = decidirAudioCercano({ aparato, prefs: prefs({ alcance: "publico" }), contexto: contexto({ lugarPublico: true }), suena: true, privado: false });
    expect(d).toEqual({ accion: "pedir_al_dueno", motivo: "otra_cuenta" });
  });
});
