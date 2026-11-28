import { describe, it, expect } from "vitest";
import {
  TipoAparato, PerfilAparato, ModoConexion, ConfigAudio,
  DatosWearable, CapacidadOfrecida,
  emparejarPorOob, preferenciasPorDefectoAparato,
  decisionAudifonosCercanos, ofrecerCapacidadesWearable,
} from "../aparatos-personales";

const audífono: TipoAparato = "audífono";
const bocina: TipoAparato = "bocina";
const wearable: TipoAparato = "wearable";

const personal: PerfilAparato = "personal";
const compartido: PerfilAparato = "compartido";
const público: PerfilAparato = "publico";

const solo: ModoConexion = "solo";
const preguntar: ModoConexion = "preguntar";
const automatico: ModoConexion = "automatico";

const configMusica: ConfigAudio = { perfil: "musica", volumen: 70 };
const configLlamadas: ConfigAudio = { perfil: "llamadas", volumen: 80 };

describe("emparejarPorOob", () => {
  it("audífono devuelve perfil personal y modo solo", () => {
    const r = emparejarPorOob(audífono);
    expect(r).toEqual({ ok: true, perfilAparato: personal, modoConexion: solo });
  });

  it("bocina devuelve perfil personal y modo solo", () => {
    const r = emparejarPorOob(bocina);
    expect(r).toEqual({ ok: true, perfilAparato: personal, modoConexion: solo });
  });

  it("wearable devuelve perfil compartido y modo preguntar", () => {
    const r = emparejarPorOob(wearable);
    expect(r).toEqual({ ok: true, perfilAparato: compartido, modoConexion: preguntar });
  });

  it("tipo no soportado retorna error", () => {
    const r = emparejarPorOob("teclado" as TipoAparato);
    expect(r).toEqual({ ok: false, motivo: "tipo de aparato no soportado por OOB" });
  });
});

describe("preferenciasPorDefectoAparato", () => {
  it("personal: conexion solo", () => {
    const r = preferenciasPorDefectoAparato("misma_cuenta", personal);
    expect(r.conexion).toBe(solo);
  });

  it("personal: perfil audio musica", () => {
    const r = preferenciasPorDefectoAparato("misma_cuenta", personal);
    expect(r.perfilAudio).toBe("musica");
  });

  it("personal: volumen 50 por defecto", () => {
    const r = preferenciasPorDefectoAparato("misma_cuenta", personal);
    expect(r.volumen).toBe(50);
  });

  it("personal: compartir false", () => {
    const r = preferenciasPorDefectoAparato("misma_cuenta", personal);
    expect(r.compartir).toBe(false);
  });

  it("compartido: misma cuenta -> automatico", () => {
    const r = preferenciasPorDefectoAparato("misma_cuenta", compartido);
    expect(r.conexion).toBe(automatico);
  });

  it("compartido: cuenta nueva -> preguntar", () => {
    const r = preferenciasPorDefectoAparato("cuenta_nueva", compartido);
    expect(r.conexion).toBe(preguntar);
  });

  it("compartido: compartir true", () => {
    const r = preferenciasPorDefectoAparato("misma_cuenta", compartido);
    expect(r.compartir).toBe(true);
  });

  it("publico: conexion automatico", () => {
    const r = preferenciasPorDefectoAparato("any", público);
    expect(r.conexion).toBe(automatico);
  });

  it("publico: compartir true", () => {
    const r = preferenciasPorDefectoAparato("any", público);
    expect(r.compartir).toBe(true);
  });
});

describe("decisionAudifonosCercanos", () => {
  it("misma cuenta: conectar automáticamente", () => {
    const r = decisionAudifonosCercanos(
      { cuentaModo: "alias", cuentaValor: "yo", esPrivada: false },
      { modo: "alias", valor: "yo" },
      false
    );
    expect(r.conectar).toBe(true);
    expect(r.mostrarSolicitud).toBe(false);
  });

  it("otra cuenta, audio no privado: mostrar solicitud", () => {
    const r = decisionAudifonosCercanos(
      { cuentaModo: "alias", cuentaValor: "yo", esPrivada: false },
      { modo: "hash", valor: "otro" },
      false
    );
    expect(r.conectar).toBe(false);
    expect(r.mostrarSolicitud).toBe(true);
  });

  it("otra cuenta, audio privado, no compartible: sin conectar, sin solicitud", () => {
    // esPrivada: true = audio es privado, no compartible
    const r = decisionAudifonosCercanos(
      { cuentaModo: "alias", cuentaValor: "yo", esPrivada: true },
      { modo: "hash", valor: "otro" },
      true
    );
    expect(r.conectar).toBe(false);
    expect(r.mostrarSolicitud).toBe(false);
    expect(r.motivo).toBe("audio privado, no compartible");
  });

  it("otra cuenta, audio privado perodueño lo marcó compartible: conectar", () => {
    // esPrivada: false = dueño marcó audio como compartible
    const r = decisionAudifonosCercanos(
      { cuentaModo: "alias", cuentaValor: "yo", esPrivada: false },
      { modo: "hash", valor: "otro" },
      true
    );
    expect(r.conectar).toBe(true);
    expect(r.mostrarSolicitud).toBe(false);
  });
});

describe("ofrecerCapacidadesWearable", () => {
  it("con permiso: tipo datos, perfil compartido", () => {
    const r = ofrecerCapacidadesWearable({ pulso: 70 }, true);
    expect(r).toEqual({ tipo: "datos", perfilAparato: "compartido" });
  });

  it("sin permiso: tipo datos, perfil personal", () => {
    const r = ofrecerCapacidadesWearable({ pasos: 1000 }, false);
    expect(r).toEqual({ tipo: "datos", perfilAparato: "personal" });
  });

  it("con pulso y sin permiso", () => {
    const r = ofrecerCapacidadesWearable({ pulso: 75 }, false);
    expect(r.tipo).toBe("datos");
    expect(r.perfilAparato).toBe("personal");
  });
});