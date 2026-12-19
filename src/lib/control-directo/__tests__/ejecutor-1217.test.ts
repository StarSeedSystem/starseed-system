import { describe, it, expect } from "vitest";
import {
  parsearOrdenFreefall,
  esOrdenRiesgosa,
  ejecutarOrdenControl,
  ResultadoEjecucion,
  AccionGramatica,
} from "../ejecutor";

describe("parsearOrdenFreefall", () => {
  it("parsea click con coordenadas", () => {
    const result = parsearOrdenFreefall("click 100,200 boton");
    expect(result).toEqual({
      tipo: "click",
      x: 100,
      y: 200,
      etiqueta: "boton",
    });
  });

  it("parsea click con selector", () => {
    const result = parsearOrdenFreefall("click boton guardar");
    expect(result).toEqual({
      tipo: "click",
      selector: "boton",
      etiqueta: "guardar",
    });
  });

  it("parsea type", () => {
    const result = parsearOrdenFreefall("type hola mundo");
    expect(result).toEqual({ tipo: "type", texto: "hola mundo" });
  });

  it("parsea press", () => {
    const result = parsearOrdenFreefall("press enter");
    expect(result).toEqual({ tipo: "press", tecla: "enter" });
  });

  it("parsea scroll", () => {
    const result = parsearOrdenFreefall("scroll 0 -100");
    expect(result).toEqual({ tipo: "scroll", dx: 0, dy: -100 });
  });

  it("parsea open", () => {
    const result = parsearOrdenFreefall("open https://ejemplo.com");
    expect(result).toEqual({ tipo: "open", url: "https://ejemplo.com" });
  });

  it("parsea say", () => {
    const result = parsearOrdenFreefall("say hola");
    expect(result).toEqual({ tipo: "say", texto: "hola" });
  });

  it("parsea done", () => {
    const result = parsearOrdenFreefall("done");
    expect(result).toEqual({ tipo: "done" });
  });

  it("ignora comentarios", () => {
    const result = parsearOrdenFreefall("# esto es un comentario");
    expect(result).toBeNull();
  });

  it("ignora linea vacia", () => {
    const result = parsearOrdenFreefall("");
    expect(result).toBeNull();
  });

  it("no reconoce comando desconocido", () => {
    const result = parsearOrdenFreefall("random otra cosa");
    expect(result).toBeNull();
  });
});

describe("esOrdenRiesgosa", () => {
  it("detecta open como riesgosa", () => {
    expect(esOrdenRiesgosa({ tipo: "open", url: "https://ejemplo.com" })).toBe(true);
  });

  it("detecta type con password", () => {
    expect(
      esOrdenRiesgosa({ tipo: "type", texto: "mi password secreta" })
    ).toBe(true);
  });

  it("no detecta type normal", () => {
    expect(esOrdenRiesgosa({ tipo: "type", texto: "hola mundo" })).toBe(false);
  });

  it("no detecta click como riesgoso", () => {
    expect(esOrdenRiesgosa({ tipo: "click" })).toBe(false);
  });

  it("no detecta press como riesgoso", () => {
    expect(esOrdenRiesgosa({ tipo: "press", tecla: "enter" })).toBe(false);
  });

  it("no detecta scroll como riesgoso", () => {
    expect(esOrdenRiesgosa({ tipo: "scroll", dx: 0, dy: -100 })).toBe(false);
  });

  it("no detecta done como riesgoso", () => {
    expect(esOrdenRiesgosa({ tipo: "done" })).toBe(false);
  });

  it("detecta type con clave", () => {
    expect(
      esOrdenRiesgosa({ tipo: "type", texto: "mi clave secreta" })
    ).toBe(true);
  });
});

describe("ejecutarOrdenControl", () => {
  it("simula modo ensayo", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "click" },
      { destino: "dom", modo: "ensayo" }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(true);
    expect(result.mensaje).toContain("simulado");
  });

  it("simula modo guia", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "type", texto: "hola" },
      { destino: "dom", modo: "guia" }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(true);
  });

  it("evita accion riesgosa sin confirmar en modo conducir", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "open", url: "https://ejemplo.com" },
      {
        destino: "dom",
        modo: "conducir",
        esRiesgoso: true,
        nivel: "proponer",
      }
    ) as Promise<ResultadoEjecucion>;
    expect(result.requiereConfirmacion).toBe(true);
    expect(result.ok).toBe(false);
  });

  it("permite accion riesgosa con nivel aplicar en modo conducir", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "open", url: "https://ejemplo.com" },
      {
        destino: "dom",
        modo: "conducir",
        esRiesgoso: true,
        nivel: "aplicar",
      }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(true);
  });

  it("usa domHandler inyectado", async () => {
    const domHandler = (_accion: AccionGramatica) =>
      Promise.resolve(true);
    const result = await ejecutarOrdenControl(
      { tipo: "click" },
      { destino: "dom" },
      { domHandler }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(true);
    expect(result.destino).toBe("dom");
  });

  it("usa nativoHandler inyectado", async () => {
    const nativoHandler = (_accion: AccionGramatica) =>
      Promise.resolve(true);
    const result = await ejecutarOrdenControl(
      { tipo: "click" },
      { destino: "nativo" },
      { nativoHandler }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(true);
    expect(result.destino).toBe("nativo");
  });

  it("usa remotoHandler inyectado", async () => {
    const remotoHandler = (_accion: AccionGramatica, _deviceId?: string) =>
      Promise.resolve(true);
    const result = await ejecutarOrdenControl(
      { tipo: "click" },
      { destino: "remoto" },
      { remotoHandler }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(true);
    expect(result.destino).toBe("remoto");
  });

  it("retorna error para destino desconocido", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "click" },
      { destino: "desconocido" as any }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(false);
    expect(result.mensaje).toContain("desconocido");
  });

  it("usa domHandler por defecto cuando no se inyecta (conecta a Mausbot)", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "click", x: 10, y: 20, etiqueta: "boton test" },
      { destino: "dom", modo: "conducir", nivel: "aplicar" }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(true);
    expect(result.destino).toBe("dom");
  });

  it("usa nativoHandler por defecto (capaz o capacidad no disponible)", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "press", tecla: "enter" },
      { destino: "nativo", modo: "conducir", nivel: "aplicar" }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(false);
    expect(result.mensaje).toBe("capacidad no disponible");
  });

  it("usa remotoHandler por defecto (sin deviceId devuelve capacidad no disponible)", async () => {
    const result = await ejecutarOrdenControl(
      { tipo: "press", tecla: "enter" },
      { destino: "remoto", modo: "conducir", nivel: "aplicar" }
    ) as Promise<ResultadoEjecucion>;
    expect(result.ok).toBe(false);
    expect(result.mensaje).toBe("capacidad no disponible");
  });
});
