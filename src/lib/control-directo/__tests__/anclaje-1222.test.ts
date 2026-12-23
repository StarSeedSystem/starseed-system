/**
 * FFV1222A · Anclaje visual: la tabla primero, la visión después y nada sale sin permiso
 * (FF-GRA-22, FF-PRV-16, FF-CAP-17..21, FF-CFG-21). Motores y reloj falsos: sin red ni esperas.
 */
import { describe, it, expect } from "vitest";
import { TurnoAnclaje, limitesAnclaje, resolverPunto, type AjustesAnclaje, type MotorAnclaje, type OpcionesAnclaje, type RespuestaMotor } from "../anclaje";
import { codificarTapada, puedeSalir, type CapturaAnclaje, type DestinoCaptura } from "../anclaje-privacidad";
import { aceptarReceptores, ajustesPorDefecto, aplicarParcheControl, type PoliticaCapa } from "../perfil";
import type { InfoElemento } from "../tabla-elementos";

const CUADRO = { ancho: 1280, alto: 800 };
const captura: CapturaAnclaje = { imagen: "data:image/jpeg;base64,AA", ancho: 1280, alto: 800, contrasenasTapadas: true };
const boton = (title: string, x: number, extra: Partial<InfoElemento> = {}) => ({ info: { role: "AXButton", title, x, y: 100, w: 80, h: 20, ...extra } as InfoElemento });
const tabla = (...entradas: { info: InfoElemento }[]) => ({ entradas, recortada: false, cuadro: CUADRO });
const con = (anclaje: PoliticaCapa) => aplicarParcheControl(ajustesPorDefecto(), { capas: { anclaje } });

function relojFalso() {
  let t = 0;
  const citas = new Set<{ en: number; fn: () => void }>();
  return {
    citas,
    ahora: () => t,
    programar(ms: number, fn: () => void) {
      const c = { en: t + ms, fn };
      citas.add(c);
      return () => void citas.delete(c);
    },
    avanzar(ms: number) {
      t += ms;
      for (const c of [...citas]) if (c.en <= t && citas.delete(c)) c.fn();
    },
  };
}
function motor(r: RespuestaMotor | null, extra: Partial<MotorAnclaje> = {}) {
  const pedidos: { instruccion: string }[] = [];
  const m: MotorAnclaje = { id: "falso", fuente: "vision-local", localizar: async (p) => (pedidos.push(p), r), ...extra };
  return Object.assign(m, { pedidos });
}
const resolver = (texto: string, o: Partial<OpcionesAnclaje>) =>
  resolverPunto(texto, { tabla: null, captura, motores: [], ajustes: ajustesPorDefecto(), reloj: relojFalso(), ...o });
const MALLA: Partial<MotorAnclaje> = { id: "malla", fuente: "vision-malla", propia: true, cifrado: true };
const EXTERNO: Partial<MotorAnclaje> = { id: "gemini", fuente: "externo", url: "https://vision.example/v1", receptor: "externos-gratis" };

describe("resolverPunto · la tabla primero", () => {
  it("con la tabla suficiente no llama a la visión", async () => {
    const m = motor({ x: 1, y: 1, confianza: 1 });
    const t = tabla(boton("Publicar", 700), boton("No publicar", 900));
    for (const frase of ["el botón Publicar", "Pulsa «publicar»", "the Publicar button"])
      expect(await resolver(frase, { tabla: t, motores: [m] })).toEqual({ punto: { x: 740, y: 110 }, fuente: "tabla", confianza: 1 });
    expect(m.pedidos).toHaveLength(0);
  });
  it("con dos iguales, otro tipo o un nombre parecido, decide la visión; apagado, no se pulsa", async () => {
    const m = motor({ x: 50, y: 60, confianza: 0.9 });
    for (const t of [tabla(boton("Borrar", 10), boton("Borrar", 300)), tabla(boton("Borrar", 10, { role: "AXLink" })), tabla(boton("No borrar", 10))])
      expect(await resolver("el botón Borrar", { tabla: t, motores: [m] })).toMatchObject({ punto: { x: 50, y: 60 }, fuente: "vision-local" });
    expect(await resolver("Borrar", { tabla: tabla(boton("Borrar", 10, { enabled: false })), motores: [m] })).toMatchObject({ motivo: "elemento_apagado" });
  });
  it("sin motor o sin captura, lo dice", async () => {
    expect(await resolver("el botón Publicar", {})).toMatchObject({ motivo: "sin_motor" });
    expect(await resolver("el botón Publicar", { captura: null, motores: [motor(null)] })).toMatchObject({ motivo: "sin_captura" });
  });
});

describe("resolverPunto · visión", () => {
  it("convierte bien con densidad 2, rejilla 0-1000 y una captura de una zona", async () => {
    const doble = { ...captura, ancho: 2560, alto: 1600 };
    expect(await resolver("x", { tabla: tabla(), captura: doble, motores: [motor({ x: 1468, y: 288, confianza: 0.9 })] })).toMatchObject({ punto: { x: 734, y: 144 } });
    expect(await resolver("x", { tabla: tabla(), captura: doble, motores: [motor({ x: 500, y: 1000, confianza: 0.9, espacio: "norm1000" })] })).toMatchObject({ punto: { x: 640, y: 799 } });
    const zona = { ...captura, ancho: 400, alto: 200, zona: { x: 600, y: 300, w: 200, h: 100 } };
    expect(await resolver("x", { tabla: tabla(), captura: zona, motores: [motor({ x: 100, y: 100, confianza: 0.9 })] })).toMatchObject({ punto: { x: 650, y: 350 } });
  });
  it("un punto fuera de la pantalla o de poca confianza no se devuelve", async () => {
    for (const [x, y] of [[1280, 10], [-1, 10], [10, 800], [Number.NaN, 1]])
      expect(await resolver("x", { motores: [motor({ x, y, confianza: 1 })] })).toMatchObject({ motivo: "fuera_de_pantalla" });
    for (const confianza of [0.59, 95, Number.NaN]) expect(await resolver("x", { motores: [motor({ x: 1, y: 1, confianza })] })).toMatchObject({ motivo: "poca_confianza" });
  });
  it("orden: local, malla propia y externo; el modelo elegido manda dentro de su escalón", async () => {
    const visto: string[] = [];
    const m = (id: string, extra: Partial<MotorAnclaje> = {}) => motor(null, { ...extra, id, localizar: async () => (visto.push(id), null) });
    const ajustes: AjustesAnclaje = { ...aceptarReceptores(con("externo")), anclaje: { motor: "b" } };
    expect(await resolver("x", { ajustes, motores: [m("gemini", EXTERNO), m("malla", MALLA), m("a"), m("b")] })).toMatchObject({ motivo: "no_encontrado" });
    expect(visto).toEqual(["b", "a", "malla", "gemini"]);
  });
  it("el tope de tiempo corta de verdad al motor, aunque no conteste; cancelar también", async () => {
    for (const [segundos, causa] of [[20, "tiempo_agotado"], [5, "tiempo_agotado"], [20, "cancelado"]] as const) {
      const reloj = relojFalso();
      const persona = new AbortController();
      const senales: AbortSignal[] = [];
      const sordo = motor(null, { localizar: (_p, s) => (senales.push(s), new Promise<null>(() => {})) });
      const r = resolver("x", { motores: [sordo], reloj, senal: persona.signal, ajustes: { ...ajustesPorDefecto(), anclaje: { segundos } } });
      reloj.avanzar(segundos * 1000 - 1);
      expect(senales.map((s) => s.aborted)).toEqual([false]);
      if (causa === "cancelado") persona.abort();
      else reloj.avanzar(1);
      expect(await r).toMatchObject({ motivo: causa });
      expect([senales[0].aborted, reloj.citas.size]).toEqual([true, 0]);
    }
  });
  it("2 pulsaciones y un solo plazo por instrucción, configurables", async () => {
    expect(limitesAnclaje(ajustesPorDefecto())).toMatchObject({ segundos: 20, pulsaciones: 2 });
    const reloj = relojFalso();
    const turno = new TurnoAnclaje(limitesAnclaje(ajustesPorDefecto()), reloj);
    expect([turno.pulsar(), turno.pulsar(), turno.pulsar()]).toEqual([true, true, false]);
    expect(await resolver("Publicar", { turno, reloj, tabla: tabla(boton("Publicar", 1)) })).toMatchObject({ motivo: "sin_pulsaciones" });
    const otro = new TurnoAnclaje(limitesAnclaje({ ...ajustesPorDefecto(), anclaje: { pulsaciones: 1, segundos: 3 } }), reloj);
    reloj.avanzar(3000);
    expect(otro.pulsar()).toBe(false);
    expect(await resolver("Publicar", { turno: otro, reloj, tabla: tabla(boton("Publicar", 1)) })).toMatchObject({ motivo: "tiempo_agotado" });
  });
});

describe("anclaje-privacidad · qué captura puede salir", () => {
  const externo = EXTERNO as DestinoCaptura;
  const malla = MALLA as DestinoCaptura;
  it("un destino remoto en claro se rechaza y el motor no recibe nada", async () => {
    const ajustes = aceptarReceptores(con("externo"));
    for (const url of ["http://vision.example/v1", "ws://vision.example"]) expect(puedeSalir(captura, { ...externo, url }, ajustes)).toBe("destino_en_claro");
    expect(puedeSalir(captura, { ...malla, url: "http://nodo.example" }, ajustes)).toBe("destino_en_claro");
    expect(puedeSalir(captura, { ...malla, cifrado: undefined }, ajustes)).toBe("destino_en_claro");
    const m = motor({ x: 1, y: 1, confianza: 1 }, { ...EXTERNO, url: "http://vision.example/v1" });
    expect(await resolver("x", { ajustes, motores: [m] })).toMatchObject({ motivo: "destino_en_claro" });
    expect(m.pedidos).toHaveLength(0);
  });
  it("externo: solo encendido en ESTA capa y con el receptor aceptado; malla: solo neurona propia", () => {
    const planExterno = aceptarReceptores(aplicarParcheControl(ajustesPorDefecto(), { capas: { planificador: "externo" } }));
    expect(puedeSalir(captura, externo, planExterno)).toBe("capa_sin_permiso");
    expect(puedeSalir(captura, externo, con("externo"))).toBe("sin_consentimiento");
    expect(puedeSalir(captura, externo, aceptarReceptores(con("externo")))).toBeNull();
    expect(puedeSalir(captura, { ...externo, receptor: "externos-pago" }, aceptarReceptores(con("externo")))).toBe("capa_sin_permiso");
    expect(puedeSalir(captura, malla, con("local"))).toBe("capa_sin_permiso");
    expect(puedeSalir(captura, malla, con("starseed"))).toBeNull();
    expect(puedeSalir(captura, { ...malla, propia: false }, con("starseed"))).toBe("neurona_ajena");
    expect(puedeSalir(captura, malla, aplicarParcheControl(con("starseed"), { privacidad: { ...con("local").privacidad, soloLocal: true } }))).toBe("solo_local");
    expect(puedeSalir(captura, { fuente: "vision-local", url: "https://vision.example" }, con("externo"))).toBe("destino_no_local");
  });
  it("sin contraseñas tapadas no sale, en local sí; y se tapan antes de codificar", async () => {
    const sinTapar = { ...captura, contrasenasTapadas: false };
    expect(puedeSalir(sinTapar, malla, con("starseed"))).toBe("contrasenas_sin_tapar");
    expect(puedeSalir(sinTapar, { fuente: "vision-local", url: "http://127.0.0.1:9/v1" }, con("local"))).toBeNull();
    const cruda = { pixeles: new Uint8ClampedArray(20 * 20 * 4).fill(200), ancho: 20, alto: 20 };
    const clave = boton("", 2, { role: "AXSecureTextField", y: 2, w: 3, h: 3 });
    let vistos = new Uint8ClampedArray();
    const codificar = async (p: Uint8ClampedArray) => ((vistos = new Uint8ClampedArray(p)), "data:,x");
    const t = { entradas: [clave], recortada: false, cuadro: { ancho: 10, alto: 10 } };
    expect((await codificarTapada(cruda, t, codificar)).contrasenasTapadas).toBe(true);
    const rojo = (x: number, y: number) => vistos[(y * 20 + x) * 4];
    expect([rojo(4, 4), rojo(9, 9), rojo(15, 15), cruda.pixeles[(4 * 20 + 4) * 4]]).toEqual([0, 0, 200, 200]);
    for (const dudosa of [null, { ...t, recortada: true }]) expect((await codificarTapada(cruda, dudosa, codificar)).contrasenasTapadas).toBe(false);
  });
  it("lo que sale de la neurona no lleva claves en la instrucción", async () => {
    const secreto = ["gh", "p_"].join("") + "a1B2".repeat(9);
    const m = motor({ x: 1, y: 1, confianza: 1 }, MALLA);
    await resolver(`el campo con ${secreto}`, { ajustes: con("starseed"), motores: [m] });
    expect(m.pedidos).toHaveLength(1);
    expect(m.pedidos[0].instruccion).not.toContain(secreto);
  });
});
