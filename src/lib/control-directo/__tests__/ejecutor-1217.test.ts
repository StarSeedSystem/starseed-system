import { describe, it, expect, vi } from "vitest";
import { ejecutarAccion, type DestinoEjecucion, type DependenciasEjecutor } from "../ejecutor";
import type { AccionControl } from "../compuerta";

describe("ejecutor de control directo", () => {
  const accion: AccionControl = { tipo: "click", objetivo: "#boton" };
  const deps: DependenciasEjecutor = {
    busMausbot: vi.fn().mockResolvedValue(true),
    nativoTauri: vi.fn().mockResolvedValue(true),
    canalRemoto: vi.fn().mockResolvedValue(true),
  };

  it("ejecuta en destino interno OS", async () => {
    const destino: DestinoEjecucion = { tipo: "interno-os" };
    const resultado = await ejecutarAccion(accion, destino, deps);
    expect(resultado.ok).toBe(true);
    expect(deps.busMausbot).toHaveBeenCalledWith(accion);
  });

  it("ejecuta en destino nativo tauri", async () => {
    const destino: DestinoEjecucion = { tipo: "nativo-tauri" };
    const resultado = await ejecutarAccion(accion, destino, deps);
    expect(resultado.ok).toBe(true);
    expect(deps.nativoTauri).toHaveBeenCalledWith(accion);
  });

  it("ejecuta en destino control remoto", async () => {
    const destino: DestinoEjecucion = { tipo: "control-remoto" };
    const resultado = await ejecutarAccion(accion, destino, deps);
    expect(resultado.ok).toBe(true);
    expect(deps.canalRemoto).toHaveBeenCalledWith(accion);
  });

  it("falla con destino no soportado", async () => {
    const destino: DestinoEjecucion = { tipo: "invalido" as any };
    const resultado = await ejecutarAccion(accion, destino, deps);
    expect(resultado.ok).toBe(false);
    expect(resultado.error).toBe("Destino no soportado");
  });
});
