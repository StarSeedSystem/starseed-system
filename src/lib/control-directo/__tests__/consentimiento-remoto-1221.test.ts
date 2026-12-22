/**
 * FDE1221D · Otra neurona: sin la aceptación del otro lado no se manda nada (contrato §7).
 * Se usa el adaptador real (`canalRemotoReal`) con un registro de sesiones nuevo y un envío falso.
 */
import { describe, it, expect, vi } from "vitest";
import { parsearLinea } from "../gramatica";
import type { Orden } from "../gramatica-tipos";
import { EjecutorControl, canalRemotoReal, puertosReales, type ContextoEjecucion } from "../ejecutor";
import { puertosConCompanero } from "../control-ui";
import { RegistroSesiones } from "@/lib/control-remoto/registro-sesiones";
import type { RespuestaOrden } from "@/lib/control-remoto/orden";

const ctx: ContextoEjecucion = { destino: "otra-neurona", neuronaDestino: "n2", modo: "conducir", nivelDestino: "controlar", cuadro: { ancho: 1000, alto: 500 } };

const linea = (l: string): Orden => parsearLinea(l) as Orden;
const respuesta = (ok: boolean, motivo = "ok", resultado?: unknown): RespuestaOrden => ({ tipo: "respuesta", nonce: "", ok, motivo, resultado });
const acepta = (sesion: string, nivel = "controlar") => respuesta(true, "ok", { sesion, nivel });

type Envio = (para: string, nombre: string, args: unknown, o?: { sesion?: string | null }) => Promise<RespuestaOrden>;

function montar(envio: Envio) {
  const mandar = vi.fn(envio);
  const ej = new EjecutorControl(ctx, { canalRemoto: canalRemotoReal(new RegistroSesiones(), mandar) });
  const nombres = () => mandar.mock.calls.map((c) => c[1]);
  return { ej, mandar, nombres };
}

describe("consentimiento remoto antes de la primera orden", () => {
  it("si el otro lado rechaza, el clic no sale y el código es remote_consent_denied", async () => {
    const { ej, nombres } = montar(async () => respuesta(false, "no-autorizado"));
    const r = await ej.ejecutar(linea("click 10 10"));
    expect(r).toMatchObject({ ok: false, ejecutado: false, codigo: "remote_consent_denied" });
    expect(r.motivo).toContain("no-autorizado");
    expect(nombres()).toEqual(["abrir-sesion"]);
  });

  it("un rechazo no se vuelve a preguntar en la orden siguiente", async () => {
    const { ej, nombres } = montar(async () => respuesta(false, "no-autorizado"));
    await ej.ejecutar(linea("click 10 10"));
    const r = await ej.ejecutar(linea("click 20 20"));
    expect(r.codigo).toBe("remote_consent_denied");
    expect(nombres()).toEqual(["abrir-sesion"]);
  });

  it("si solo concede «ver», no se manda ninguna orden", async () => {
    const { ej, nombres } = montar(async () => acepta("s1", "ver"));
    const r = await ej.ejecutar(linea("click 10 10"));
    expect(r.codigo).toBe("remote_consent_denied");
    expect(nombres()).toEqual(["abrir-sesion"]);
  });

  it("con aceptación pide permiso una sola vez y las órdenes llevan la sesión", async () => {
    const { ej, mandar, nombres } = montar(async (_p, nombre) => (nombre === "abrir-sesion" ? acepta("s1") : respuesta(true)));
    expect(await ej.ejecutar(linea("click 10 10"))).toMatchObject({ ok: true, ejecutado: true });
    expect(await ej.ejecutar(linea("click 20 20"))).toMatchObject({ ok: true, ejecutado: true });
    expect(nombres()).toEqual(["abrir-sesion", "gesto", "gesto"]);
    expect(mandar.mock.calls[2][3]).toMatchObject({ sesion: "s1", nivel: "controlar" });
  });

  it("si la sesión caducó en el otro lado, pide una nueva y repite la orden una vez", async () => {
    let abiertas = 0;
    const { ej, nombres } = montar(async (_p, nombre, _a, o) => {
      if (nombre === "abrir-sesion") return acepta(`s${++abiertas}`);
      return o?.sesion === "s1" ? respuesta(false, "sesion-caducada") : respuesta(true);
    });
    expect(await ej.ejecutar(linea("click 10 10"))).toMatchObject({ ok: true, ejecutado: true });
    expect(nombres()).toEqual(["abrir-sesion", "gesto", "abrir-sesion", "gesto"]);
  });

  it("si la persona termina el control allí, no se vuelve a pedir ni a mandar", async () => {
    const { ej, nombres } = montar(async (_p, nombre) => (nombre === "abrir-sesion" ? acepta("s1") : respuesta(false, "parada-nativa")));
    expect((await ej.ejecutar(linea("click 10 10"))).codigo).toBe("remote_consent_denied");
    expect((await ej.ejecutar(linea("click 20 20"))).codigo).toBe("remote_consent_denied");
    expect(nombres()).toEqual(["abrir-sesion", "gesto"]);
  });

  it("los dos caminos reales (ejecutor y orbe) traen la petición de permiso", () => {
    expect(puertosReales().canalRemoto?.pedirSesion).toBeTypeOf("function");
    expect(puertosConCompanero(undefined, "conducir", () => {}).canalRemoto?.pedirSesion).toBeTypeOf("function");
  });
});
