import { describe, it, expect } from "vitest";
import {
  MIME_OOB_EP,
  MIME_OOB_LE,
  CAPACIDADES_WEARABLE,
  analizarOob,
  analizarNdef,
  idAparato,
  aparatoPorDefecto,
  preferenciasAparatosPorDefecto,
  establecerAparato,
  quitarAparato,
  sanearAparato,
  decidirEmparejar,
  capacidadesOfrecidas,
  concederPermiso,
  decidirAudifonos,
  aplicarRespuesta,
  type PreferenciasAparato,
  type PreferenciasAparatos,
} from "../aparatos-personales";

const DIRECCION = [0x11, 0x22, 0x33, 0x44, 0x55, 0x66];

function oobEp(conConfirmacion = true, conRandomizador = true): Uint8Array {
  const extra = (conConfirmacion ? 16 : 0) + (conRandomizador ? 16 : 0);
  const total = 2 + 6 + 3 + extra;
  const b = new Uint8Array(total);
  const declarada = total - 2;
  b[0] = declarada & 255;
  b[1] = (declarada >> 8) & 255;
  b.set(DIRECCION, 2);
  b.set([0x04, 0x18, 0x00], 8);
  for (let i = 11; i < total; i++) b[i] = (i * 7) & 255;
  return b;
}

function oobLe(rol = 0x02, conConfirmacion = true, conRandomizador = true): Uint8Array {
  const extra = (conConfirmacion ? 16 : 0) + (conRandomizador ? 16 : 0);
  const total = 3 + 6 + extra;
  const b = new Uint8Array(total);
  b[0] = rol;
  const declarada = total - 3;
  b[1] = declarada & 255;
  b[2] = (declarada >> 8) & 255;
  b.set(DIRECCION, 3);
  for (let i = 9; i < total; i++) b[i] = (i * 3) & 255;
  return b;
}

function registroNdef(
  tnf: number,
  tipoTexto: string,
  payload: Uint8Array,
  mb: boolean,
  me: boolean,
  sr = true,
): Uint8Array {
  const tipo = new TextEncoder().encode(tipoTexto);
  const n = payload.length;
  const flags = (tnf & 0x07) | (sr ? 0x10 : 0) | (mb ? 0x80 : 0) | (me ? 0x40 : 0);
  const cabecera = sr
    ? [flags, tipo.length, n]
    : [flags, tipo.length, (n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
  const salida = new Uint8Array(cabecera.length + tipo.length + n);
  salida.set(cabecera, 0);
  salida.set(tipo, cabecera.length);
  salida.set(payload, cabecera.length + tipo.length);
  return salida;
}

function unir(partes: Uint8Array[]): Uint8Array {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const salida = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    salida.set(p, i);
    i += p.length;
  }
  return salida;
}

describe("NFC1126J · análisis NDEF de emparejamiento Bluetooth", () => {
  it("lee un registro OOB clásico (EP): dirección, clase y pruebas", () => {
    const r = analizarOob(MIME_OOB_EP, oobEp());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aparato.tipo).toBe("ep");
    expect(r.aparato.direccion).toBe("11:22:33:44:55:66");
    expect(r.aparato.claseDispositivo).toBe(0x001804);
    expect(r.aparato.tieneConfirmacion).toBe(true);
    expect(r.aparato.tieneRandomizador).toBe(true);
  });

  it("lee un registro OOB de baja energía (LE) con su rol", () => {
    const r = analizarOob(MIME_OOB_LE, oobLe(0x02));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aparato.tipo).toBe("le");
    expect(r.aparato.direccion).toBe("11:22:33:44:55:66");
    expect(r.aparato.rolLe).toBe("ambos");
  });

  it("un OOB corto no tiene confirmación ni randomizador", () => {
    const r = analizarOob(MIME_OOB_EP, oobEp(false, false));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.aparato.tieneConfirmacion).toBe(false);
    expect(r.aparato.tieneRandomizador).toBe(false);
  });

  it("rechaza un tipo MIME que no es de emparejamiento", () => {
    expect(analizarOob("application/vnd.starseed.neurona", oobEp()).ok).toBe(false);
  });

  it("rechaza una dirección vacía o de difusión", () => {
    const ceros = oobEp();
    ceros.fill(0, 2, 8);
    expect(analizarOob(MIME_OOB_EP, ceros).ok).toBe(false);
    const difusion = oobEp();
    difusion.fill(0xff, 2, 8);
    expect(analizarOob(MIME_OOB_EP, difusion).ok).toBe(false);
  });

  it("rechaza un registro truncado", () => {
    expect(analizarOob(MIME_OOB_EP, oobEp().subarray(0, 8)).ok).toBe(false);
    expect(analizarOob(MIME_OOB_LE, oobLe().subarray(0, 7)).ok).toBe(false);
  });

  it("encuentra el OOB entre varios registros NDEF", () => {
    const texto = registroNdef(1, "T", new Uint8Array([0x02, 0x65, 0x73, 0x48, 0x6f, 0x6c, 0x61]), true, false);
    const oob = registroNdef(2, MIME_OOB_EP, oobEp(), false, true);
    const r = analizarNdef(unir([texto, oob]));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.aparato.direccion).toBe("11:22:33:44:55:66");
  });

  it("un mensaje NDEF sin OOB se rechaza con motivo", () => {
    const texto = registroNdef(1, "T", new Uint8Array([0x02, 0x65, 0x73]), true, true);
    const r = analizarNdef(texto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.motivo.length).toBeGreaterThan(0);
  });

  it("idAparato es estable y no depende de mayúsculas de la dirección", () => {
    expect(idAparato({ direccion: "11:22:33:44:55:66" })).toBe(idAparato({ direccion: "11:22:33:44:55:66" }));
    expect(idAparato({ direccion: "aa:bb:cc:dd:ee:ff" })).toBe("bluetooth:AA:BB:CC:DD:EE:FF");
  });
});

describe("NFC1126J · preferencias por aparato", () => {
  const aparato = analizarOob(MIME_OOB_EP, oobEp());
  const base = aparato.ok ? aparatoPorDefecto(aparato.aparato, "audifonos") : null;

  it("el aparato leído del NDEF nace en modo seguro: personal y preguntar", () => {
    expect(base).not.toBeNull();
    if (!base) return;
    expect(base.visibilidad).toBe("personal");
    expect(base.conexion).toBe("preguntar");
    expect(base.volumen).toBeGreaterThan(0);
    expect(base.volumen).toBeLessThanOrEqual(1);
    expect(base.capacidades).toEqual([]);
  });

  it("un wearable expone sus capacidades, pero sin permiso concedido", () => {
    if (!base) return;
    const p = aparatoPorDefecto(aparato.ok ? aparato.aparato : { tipo: "ep", direccion: "11:22:33:44:55:66" }, "wearable");
    expect(p.capacidades).toEqual([...CAPACIDADES_WEARABLE]);
    expect(capacidadesOfrecidas(p).every((c) => c.permiso === "pedir" && !c.ofrecida)).toBe(true);
  });

  it("sanear impide que unos audífonos personales sean públicos y ajusta el volumen", () => {
    if (!base) return;
    const p = sanearAparato({ ...base, visibilidad: "publico", volumen: 4 });
    expect(p.visibilidad).toBe("personal");
    expect(p.volumen).toBe(1);
    const bajo = sanearAparato({ ...base, volumen: -2 });
    expect(bajo.volumen).toBe(0);
  });

  it("compartido sin contactos vuelve a personal; y sin wearable no hay capacidades", () => {
    if (!base) return;
    const p = sanearAparato({ ...base, visibilidad: "compartido", compartidoCon: [], capacidades: [...CAPACIDADES_WEARABLE] });
    expect(p.visibilidad).toBe("personal");
    expect(p.capacidades).toEqual([]);
    expect(p.permisos).toEqual({});
  });

  it("una bocina sí puede ser pública y compartirse con contactos", () => {
    if (!base) return;
    const publica = sanearAparato({ ...base, tipo: "bocina", visibilidad: "publico" });
    expect(publica.visibilidad).toBe("publico");
    const compartida = sanearAparato({ ...base, tipo: "bocina", visibilidad: "compartido", compartidoCon: ["ana", "ana", "luis"] });
    expect(compartida.visibilidad).toBe("compartido");
    expect(compartida.compartidoCon).toEqual(["ana", "luis"]);
  });

  it("establecer y quitar aparatos no muta el mapa original", () => {
    if (!base) return;
    const prefs = preferenciasAparatosPorDefecto();
    const conUno = establecerAparato(prefs, base);
    expect(prefs.porAparato[base.id]).toBeUndefined();
    expect(conUno.porAparato[base.id]).toEqual(base);
    const sin = quitarAparato(conUno, base.id);
    expect(sin.porAparato[base.id]).toBeUndefined();
    expect(conUno.porAparato[base.id]).toBeDefined();
  });
});

describe("NFC1126J · decisión de emparejar al tocar", () => {
  const prefs = (cambios: Partial<PreferenciasAparato>): PreferenciasAparato => {
    const a = analizarOob(MIME_OOB_EP, oobEp());
    if (!a.ok) throw new Error("OOB de prueba inválido");
    return sanearAparato({ ...aparatoPorDefecto(a.aparato, "audifonos"), ...cambios });
  };

  it("con la misma cuenta y «conectar solo» conecta con el perfil y el volumen", () => {
    const d = decidirEmparejar({ prefs: prefs({ conexion: "conectar_solo", perfilAudio: "musica", volumen: 0.3 }), mismaCuenta: true, esContacto: false });
    expect(d).toEqual({ accion: "conectar", perfilAudio: "musica", volumen: 0.3 });
  });

  it("con «preguntar» no conecta solo", () => {
    const d = decidirEmparejar({ prefs: prefs({ conexion: "preguntar" }), mismaCuenta: true, esContacto: false });
    expect(d).toEqual({ accion: "preguntar", motivo: "preferencia" });
  });

  it("con «no conectar» nunca conecta", () => {
    const d = decidirEmparejar({ prefs: prefs({ conexion: "no_conectar" }), mismaCuenta: true, esContacto: false });
    expect(d).toEqual({ accion: "no_conectar", motivo: "preferencia" });
  });

  it("un aparato personal no se entrega a otra cuenta, ni aunque sea contacto", () => {
    const d = decidirEmparejar({ prefs: prefs({ visibilidad: "personal", conexion: "conectar_solo" }), mismaCuenta: false, esContacto: true });
    expect(d).toEqual({ accion: "no_conectar", motivo: "aparato_ajeno" });
  });

  it("un aparato compartido solo atiende a contactos", () => {
    const p = prefs({ tipo: "bocina", visibilidad: "compartido", compartidoCon: ["ana"], conexion: "conectar_solo" });
    expect(decidirEmparejar({ prefs: p, mismaCuenta: false, esContacto: false })).toEqual({ accion: "no_conectar", motivo: "aparato_ajeno" });
    expect(decidirEmparejar({ prefs: p, mismaCuenta: false, esContacto: true })).toEqual({ accion: "conectar", perfilAudio: p.perfilAudio, volumen: p.volumen });
  });

  it("un aparato público deja entrar a otras cuentas según su modo de conexión", () => {
    const p = prefs({ tipo: "bocina", visibilidad: "publico", conexion: "conectar_solo" });
    expect(decidirEmparejar({ prefs: p, mismaCuenta: false, esContacto: false }).accion).toBe("conectar");
  });
});

describe("NFC1126J · wearables: capacidades con permiso explícito", () => {
  const wearable = (): PreferenciasAparato => {
    const a = analizarOob(MIME_OOB_LE, oobLe());
    if (!a.ok) throw new Error("OOB de prueba inválido");
    return aparatoPorDefecto(a.aparato, "wearable");
  };

  it("conceder una capacidad la deja ofrecida; denegarla la apaga", () => {
    const conPulso = concederPermiso(wearable(), "pulso", true);
    const pulso = capacidadesOfrecidas(conPulso).find((c) => c.capacidad === "pulso");
    expect(pulso).toEqual({ capacidad: "pulso", ofrecida: true, permiso: "concedido" });
    const sinPulso = concederPermiso(conPulso, "pulso", false);
    expect(capacidadesOfrecidas(sinPulso).find((c) => c.capacidad === "pulso")).toEqual({ capacidad: "pulso", ofrecida: false, permiso: "no" });
  });

  it("no se puede conceder una capacidad que el aparato no expone", () => {
    const a = analizarOob(MIME_OOB_EP, oobEp());
    if (!a.ok) throw new Error("OOB de prueba inválido");
    const audifonos = aparatoPorDefecto(a.aparato, "audifonos");
    const r = concederPermiso(audifonos, "pulso", true);
    expect(r.permisos.pulso).toBeUndefined();
    expect(capacidadesOfrecidas(r)).toEqual([]);
  });
});

describe("NFC1126J · audífonos que se acercan a lo que suena", () => {
  const audifonos = (cambios: Partial<PreferenciasAparato> = {}): PreferenciasAparato => {
    const a = analizarOob(MIME_OOB_EP, oobEp());
    if (!a.ok) throw new Error("OOB de prueba inválido");
    return sanearAparato({ ...aparatoPorDefecto(a.aparato, "audifonos"), ...cambios });
  };

  it("con la misma cuenta se conecta directo a lo que suena", () => {
    const d = decidirAudifonos({ aparato: audifonos(), mismaCuenta: true, esContacto: false, audioCompartible: false, neuronaQueSuena: "n1" });
    expect(d).toEqual({ accion: "conectar", via: "directo" });
  });

  it("lo privado de otra cuenta nunca se ofrece", () => {
    const d = decidirAudifonos({ aparato: audifonos(), mismaCuenta: false, esContacto: true, audioCompartible: false, neuronaQueSuena: "n1" });
    expect(d).toEqual({ accion: "no_ofrecer", motivo: "privado" });
  });

  it("si el dueño dijo «nunca» para esa neurona, no se vuelve a pedir", () => {
    const d = decidirAudifonos({ aparato: audifonos(), mismaCuenta: false, esContacto: true, audioCompartible: true, neuronaQueSuena: "n1", respuestaGuardada: "nunca" });
    expect(d).toEqual({ accion: "no_ofrecer", motivo: "nunca" });
  });

  it("con «siempre» o «una vez» guardados se conecta por la malla", () => {
    const base = { aparato: audifonos(), mismaCuenta: false, esContacto: true, audioCompartible: true, neuronaQueSuena: "n1" };
    expect(decidirAudifonos({ ...base, respuestaGuardada: "siempre" })).toEqual({ accion: "conectar", via: "malla" });
    expect(decidirAudifonos({ ...base, respuestaGuardada: "una_vez" })).toEqual({ accion: "conectar", via: "malla" });
  });

  it("sin respuesta previa se pide al dueño con las tres opciones", () => {
    const d = decidirAudifonos({ aparato: audifonos(), mismaCuenta: false, esContacto: true, audioCompartible: true, neuronaQueSuena: "n1" });
    expect(d.accion).toBe("solicitar");
    if (d.accion === "solicitar") expect(d.opciones).toEqual(["una_vez", "siempre", "nunca"]);
  });

  it("unos audífonos personales también pueden pedir escuchar a otra cuenta", () => {
    const d = decidirAudifonos({ aparato: audifonos({ visibilidad: "personal" }), mismaCuenta: false, esContacto: false, audioCompartible: true, neuronaQueSuena: "n1" });
    expect(d.accion).toBe("solicitar");
  });

  it("unos audífonos compartidos también piden permiso a la otra cuenta", () => {
    const p = audifonos({ visibilidad: "compartido", compartidoCon: ["ana"] });
    const d = decidirAudifonos({ aparato: p, mismaCuenta: false, esContacto: true, audioCompartible: true, neuronaQueSuena: "n1" });
    expect(d.accion).toBe("solicitar");
  });

  it("aplicar una respuesta: «una vez» no se guarda; «siempre» y «nunca» sí", () => {
    const r = aplicarRespuesta({}, "n1", "una_vez");
    expect(r).toEqual({});
    expect(aplicarRespuesta(r, "n1", "siempre")).toEqual({ n1: "siempre" });
    expect(aplicarRespuesta({ n1: "siempre" }, "n1", "nunca")).toEqual({ n1: "nunca" });
  });
});
