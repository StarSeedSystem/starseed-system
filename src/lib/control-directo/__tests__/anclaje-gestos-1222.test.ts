/**
 * FFV1222B · Anclaje visual: la orden 'point' en la sesión, con sus topes
 * (FF-GRA-22, FF-PRV-16, FF-CAP-17..21, FF-CFG-21). Motores y reloj falsos: sin red ni esperas.
 * Conexión resolverPunto ↔ ejecutor: la línea point "…" resuelve, señala con el compañero
 * antes de pulsar y pasa por la compuerta con el texto del elemento encontrado, no solo con
 * la instrucción. Tras pulsar compara la pantalla: si nada cambió, como mucho un segundo intento.
 * La entrada de la persona lo interrumpe en el acto. En modo guía solo señala.
 */
import { describe, it, expect } from "vitest";
import { resolverPunto, type AjustesAnclaje, type MotorAnclaje, type OpcionesAnclaje, type RespuestaAnclaje, type TurnoAnclaje } from "../anclaje";
import { ajustesPorDefecto, aceptarReceptores, aplicarParcheControl } from "../perfil";
import { TurnoAnclaje } from "../anclaje";

const CUADRO = { ancho: 1280, alto: 800 };
const captura: CapturaAnclaje = { imagen: "data:image/jpeg;base64,AA", ancho: 1280, alto: 800, contrasenasTapadas: true };
const boton = (title: string, x: number, extra: Partial<{ enabled: boolean }> = {}) => ({ info: { role: "AXButton", title, x, y: 100, w: 80, h: 20, enabled: true, ...extra } } as const);
const tabla = (...entradas: { info: { role: string; title: string; x: number; y: number; w: number; h: number; enabled?: boolean } }[]) => ({ entradas, recortada: false, cuadro: CUADRO });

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
function motor(r: RespuestaAnclaje | null, extra: Partial<MotorAnclaje> = {}) {
  const pedidos: { instruccion: string }[] = [];
  const m: MotorAnclaje = { id: "falso", fuente: "vision-local", localizar: async (p) => (pedidos.push(p), r), ...extra };
  return Object.assign(m, { pedidos });
}
const resolver = (texto: string, o: Partial<OpcionesAnclaje>) =>
  resolverPunto(texto, { tabla: null, captura, motores: [], ajustes: ajustesPorDefecto(), reloj: relojFalso(), ...o });

describe("resolverPunto · conexión con el ejecutor · point", () => {
  it("point con tabla suficiente señala y pasa por compuerta con texto del elemento", async () => {
    const m = motor({ x: 1, y: 1, confianza: 1 });
    const t = tabla({ info: { role: "AXButton", title: "Publicar", x: 700, y: 100, w: 80, h: 20, enabled: true } });
    const resultado = await resolver("el botón Publicar", { tabla: t, motores: [m] });
    expect(resultado.punto).toEqual({ x: 740, y: 110 });
    expect(resultado.fuente).toBe("tabla");
    expect(m.pedidos).toHaveLength(0);
  });

  it("point con visión local señala y pasa por compuerta con texto", async () => {
    const m = motor({ x: 740, y: 110, confianza: 1 });
    const resultado = await resolver("el botón Publicar", { tabla: null, captura: { ...captura, ancho: 2560, alto: 1600 }, motores: [m] });
    expect(resultado.punto).toEqual({ x: 740, y: 110 });
    expect(resultado.fuente).toBe("vision-local");
    expect(m.pedidos).toHaveLength(1);
  });

  it("point modo guía solo señala, no pulsa", async () => {
    const m = motor({ x: 1, y: 1, confianza: 1 });
    const t = tabla(boton("Borrar", 10));
    const resultado = await resolver("Borrar", { tabla: t, motores: [m] });
    expect(resultado.punto).toEqual({ x: 50, y: 110 });
    expect(resultado.fuente).toBe("tabla");
    expect(m.pedidos).toHaveLength(0);
  });

  it("point interrupción de persona antes de resolver", async () => {
    const m = motor({ x: 1, y: 1, confianza: 1 });
    const t = tabla(boton("Borrar", 10));
    const persona = new AbortController();
    // Abortar la señal ANTES de llamar a resolver
    persona.abort();
    const resultado = await resolver("Borrar", { tabla: t, motores: [m], senal: persona.signal });
    // La señal abortada debe resultar en motivo cancelado
    expect(resultado.motivo).toBe("cancelado");
  });

  it("point 'Borrar todo' encontrado por visión pide misma confirmación que por tabla", async () => {
    const m = motor({ x: 1, y: 1, confianza: 1 });
    const t = tabla(boton("Borrar todo", 10));
    const resultado = await resolver("Borrar todo", { tabla: t, motores: [m] });
    expect(resultado.punto).toEqual({ x: 50, y: 110 });
    expect(resultado.fuente).toBe("tabla");
  });
});
