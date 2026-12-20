/**
 * SIM1220-D9 · una trama HDLC más larga que el tope del destramador se descarta ENTERA (estado «descartar hasta el
 * siguiente FLAG»): antes, al pasarse se reiniciaba a mitad y la cola de la trama salía como una trama «válida»
 * truncada (paquete fantasma para `leerPaquete`).
 */
import { describe, expect, it } from "vitest";
import { DestramadorHdlc, tramar } from "../reticulum-trama";

const iguales = (a: Uint8Array | undefined, b: Uint8Array) => !!a && a.length === b.length && a.every((v, i) => v === b[i]);

describe("SIM1220-D9 · DestramadorHdlc descarta entera la trama que pasa del tope", () => {
  it("80 B con tope 64: no sale nada (antes una cola de 15 B)", () => {
    expect(new DestramadorHdlc(64).alimentar(tramar(new Uint8Array(80).fill(0x41)))).toHaveLength(0);
  });

  it("1 500 B de ruido con el tope por defecto (1 024): no sale nada (antes una cola de ~475 B)", () => {
    const basura = Uint8Array.from([0x7e, ...new Uint8Array(1500).fill(0x41), 0x7e]);
    expect(new DestramadorHdlc().alimentar(basura)).toHaveLength(0);
  });

  it("tras la trama gigante, la siguiente trama buena llega entera (también si la gigante y la buena comparten FLAG)", () => {
    const buena = Uint8Array.from([0x11, 0x22, 0x7e, 0x33]);
    const gigante = tramar(new Uint8Array(80).fill(0x41));
    // compartiendo el FLAG de cierre/apertura
    const flujo = Uint8Array.from([...gigante.subarray(0, gigante.length - 1), ...tramar(buena)]);
    const d = new DestramadorHdlc(64);
    const out = d.alimentar(flujo);
    expect(out).toHaveLength(1);
    expect(iguales(out[0], buena)).toBe(true);
    // y con FLAG propio
    const out2 = new DestramadorHdlc(64).alimentar(Uint8Array.from([...gigante, ...tramar(buena)]));
    expect(out2).toHaveLength(1);
    expect(iguales(out2[0], buena)).toBe(true);
  });

  it("el descarte sobrevive entre llamadas (el cable entrega la trama gigante en trozos)", () => {
    const d = new DestramadorHdlc(64);
    const gigante = tramar(new Uint8Array(200).fill(0x41));
    const salidas: Uint8Array[] = [];
    for (let i = 0; i < gigante.length; i += 7) salidas.push(...d.alimentar(gigante.subarray(i, i + 7)));
    expect(salidas).toHaveLength(0);
    const buena = Uint8Array.of(0x01, 0x02, 0x03);
    expect(d.alimentar(tramar(buena)).map((t) => Array.from(t))).toEqual([[1, 2, 3]]);
  });

  it("un ESC seguido de un byte inválido a mitad de trama también descarta TODA esa trama (no sale su cola)", () => {
    const d = new DestramadorHdlc();
    const mala = Uint8Array.from([0x7e, 0x01, 0x02, 0x7d, 0x41, 0x05, 0x06, 0x07, 0x7e]);
    expect(d.alimentar(mala)).toHaveLength(0);
    expect(d.alimentar(tramar(Uint8Array.of(0x33))).map((t) => Array.from(t))).toEqual([[0x33]]);
  });

  it("una trama de exactamente el tope sigue pasando; reiniciar() sale del descarte", () => {
    const justa = new Uint8Array(64).fill(0x42);
    expect(new DestramadorHdlc(64).alimentar(tramar(justa))).toHaveLength(1);
    const d = new DestramadorHdlc(64);
    d.alimentar(Uint8Array.from([0x7e, ...new Uint8Array(70).fill(0x41)])); // en descarte, sin cierre
    d.reiniciar();
    expect(d.alimentar(Uint8Array.of(0x09, 0x7e)).map((t) => Array.from(t))).toEqual([[0x09]]);
  });
});
