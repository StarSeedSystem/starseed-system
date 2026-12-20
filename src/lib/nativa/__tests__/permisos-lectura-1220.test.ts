// PRM1220B · Permisos ya dados que la lista enseñaba como «Sin dato todavía»:
// la Red local en macOS (se deduce de la antena Wi-Fi local) y la Accesibilidad en Android (la mide el control).
import { describe, expect, it } from "vitest";
import { estadoAccesibilidadAndroid, leerEstadosSistema, type DepsEjecutor } from "../permisos-inicio-ejecutor";

function deps(respuestas: Record<string, unknown>): DepsEjecutor {
  return {
    llamar: async (comando: string) =>
      comando in respuestas ? { ok: true, valor: respuestas[comando] as never } : { ok: false, motivo: "sin-comando" },
    esperar: async () => {},
  } as unknown as DepsEjecutor;
}

describe("PRM1220B · lectura de permisos ya concedidos", () => {
  it("macOS: con la antena Wi-Fi local viva, la Red local sale concedida", async () => {
    const r = await leerEstadosSistema("macos", deps({ antenas_estado: { antenas: [{ id: "wifi-local", estado: "viva" }] } }));
    expect(r.estados["red-local"]).toBe("concedido");
  });

  it("macOS: con la antena sin permiso, la Red local sale denegada; sin dato, no se inventa", async () => {
    const neg = await leerEstadosSistema("macos", deps({ antenas_estado: { antenas: [{ id: "wifi-local", estado: "sin-permiso" }] } }));
    expect(neg.estados["red-local"]).toBe("denegado");
    const nada = await leerEstadosSistema("macos", deps({ antenas_estado: { antenas: [{ id: "wifi-local", estado: "apagada" }] } }));
    expect(nada.estados["red-local"]).toBeUndefined();
  });

  it("Android: la Accesibilidad sale concedida si el control no la da por faltante", async () => {
    const r = await leerEstadosSistema("android", deps({ control_capacidades: { falta: ["consentimiento-pantalla"] } }));
    expect(r.estados.accesibilidad).toBe("concedido");
    const no = await leerEstadosSistema("android", deps({ control_capacidades: { falta: ["servicio-accesibilidad"] } }));
    expect(no.estados.accesibilidad).toBe("no-concedido");
  });

  it("Android: sin la lista del control (app anterior) no se dice nada", () => {
    expect(estadoAccesibilidadAndroid({})).toBeNull();
    expect(estadoAccesibilidadAndroid(null)).toBeNull();
  });

  it("lo que manda el sistema directamente gana a lo deducido", async () => {
    const r = await leerEstadosSistema(
      "macos",
      deps({ permisos_sistema_estado: { estados: { "red-local": "no-concedido" } }, antenas_estado: { antenas: [{ id: "wifi-local", estado: "viva" }] } }),
    );
    expect(r.estados["red-local"]).toBe("no-concedido");
  });
});
