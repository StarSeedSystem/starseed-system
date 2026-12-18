import { describe, it, expect } from "vitest";
import {
  SesionControl,
  EstadoSesion,
  OrdenEjecucion,
  TiemposAccion,
  PlanificadorFalso,
  DecisorFalso,
  crearSesion,
  ejecutarSesion,
  siguienteEstado,
  registrarTiempos,
  DobleEscDetector,
  crearDobleEscDetector,
  PausaDetector,
  crearPausaDetector,
} from "../sesion";
import type { DestinoControl } from "../destinos";

function destinoLocal(): DestinoControl {
  return {
    id: "local",
    tipo: "esta-neurona",
    nombre: "Esta neurona",
    color: "#00F0FF",
    nivelPermiso: "actuar",
    medioPreferido: "capa",
    requiereConsentimiento: false,
  };
}

describe("control-directo · sesion · DobleEscDetector", () => {
  it("detecta doble Esc dentro del umbral", () => {
    const detector = crearDobleEscDetector(500);
    detector.registrarEsc();
    expect(detector.esDobleEsc()).toBe(false);
    detector.registrarEsc();
    expect(detector.esDobleEsc()).toBe(true);
  });

  it("no detecta doble Esc si pasa el tiempo", () => {
    const detector = crearDobleEscDetector(100);
    detector.registrarEsc();
    // Simular paso de tiempo usando método de test
    (detector as any)._testSetUltimoEsc(Date.now() - 200);
    detector.registrarEsc();
    expect(detector.esDobleEsc()).toBe(false);
  });

  it("reinicia tras detectar doble Esc", () => {
    const detector = crearDobleEscDetector(500);
    detector.registrarEsc();
    detector.registrarEsc();
    expect(detector.esDobleEsc()).toBe(true);
    detector.reiniciar();
    expect(detector.esDobleEsc()).toBe(false);
  });
});

describe("control-directo · sesion · PausaDetector", () => {
  it("detecta pausa por entrada de usuario", () => {
    const detector = crearPausaDetector();
    detector.activar();
    expect(detector.estaPausado()).toBe(true);
  });

  it("reanuda al desactivar", () => {
    const detector = crearPausaDetector();
    detector.activar();
    detector.desactivar();
    expect(detector.estaPausado()).toBe(false);
  });
});

describe("control-directo · sesion · PlanificadorFalso", () => {
  it("escribe órdenes en flujo línea por línea", async () => {
    const planificador = new PlanificadorFalso([
      "click #btn-enviar",
      "type #input-texto hola mundo",
      "press Enter",
      "done",
    ]);
    const ordenes: string[] = [];
    for await (const orden of planificador.planificar("enviar mensaje")) {
      ordenes.push(orden);
    }
    expect(ordenes).toEqual([
      "click #btn-enviar",
      "type #input-texto hola mundo",
      "press Enter",
      "done",
    ]);
  });

  it("devuelve array vacío si no hay plan", async () => {
    const planificador = new PlanificadorFalso([]);
    const ordenes: string[] = [];
    for await (const orden of planificador.planificar("nada")) {
      ordenes.push(orden);
    }
    expect(ordenes).toEqual([]);
  });
});

describe("control-directo · sesion · DecisorFalso", () => {
  it("responde preguntas cerradas del decisor", () => {
    const decisor = new DecisorFalso({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    });
    expect(decisor.esParaMi({})).toBe(true);
    expect(decisor.yaHecho({})).toBe(false);
    expect(decisor.esRiesgoso({})).toBe(false);
    expect(decisor.planViejo({})).toBe(false);
  });

  it("permite configurar respuestas diferentes", () => {
    const decisor = new DecisorFalso({
      esParaMi: false,
      yaHecho: true,
      esRiesgoso: true,
      planViejo: true,
    });
    expect(decisor.esParaMi({})).toBe(false);
    expect(decisor.yaHecho({})).toBe(true);
    expect(decisor.esRiesgoso({})).toBe(true);
    expect(decisor.planViejo({})).toBe(true);
  });
});

describe("control-directo · sesion · TiemposAccion", () => {
  it("registra los seis tiempos por acción", () => {
    const tiempos = registrarTiempos({
      observacionMs: 10,
      inferenciaMs: 50,
      envioMs: 5,
      respuestaMs: 100,
    });
    expect(tiempos.observacionMs).toBe(10);
    expect(tiempos.inferenciaMs).toBe(50);
    expect(tiempos.envioMs).toBe(5);
    expect(tiempos.respuestaMs).toBe(100);
    expect(tiempos.timestamp).toBeDefined();
  });
});

describe("control-directo · sesion · crearSesion", () => {
  it("crea una sesión con estado inicial", () => {
    const planificador = new PlanificadorFalso([]);
    const decisor = new DecisorFalso({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false });
    const sesion = crearSesion({
      peticion: "abre safari",
      modo: "conducir",
      destino: destinoLocal(),
      planificador,
      decisor,
    });
    expect(sesion.estado).toBe("iniciando");
    expect(sesion.peticion).toBe("abre safari");
    expect(sesion.modo).toBe("conducir");
    expect(sesion.ordenesEjecutadas).toEqual([]);
    expect(sesion.tiempos).toEqual([]);
  });
});

describe("control-directo · sesion · ejecutarSesion con planificador falso", () => {
  it("ejecuta órdenes en flujo y registra tiempos", async () => {
    const planificador = new PlanificadorFalso([
      "click #btn",
      "type #input texto",
      "done",
    ]);
    const decisor = new DecisorFalso({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    });
    const sesion = await ejecutarSesion({
      peticion: "escribe texto",
      modo: "conducir",
      destino: destinoLocal(),
      planificador,
      decisor,
    });
    expect(sesion.estado).toBe("completada");
    expect(sesion.ordenesEjecutadas.map(o => o.orden)).toEqual(["click #btn", "type #input texto", "done"]);
    expect(sesion.tiempos.length).toBe(3);
  });

  it("se para con doble Esc", async () => {
    const planificador = new PlanificadorFalso([
      "click #btn1",
      "click #btn2",
      "click #btn3",
    ]);
    const decisor = new DecisorFalso({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    });
    const detector = crearDobleEscDetector(500);
    detector.registrarEsc();
    detector.registrarEsc(); // Doble Esc activado

    const sesion = await ejecutarSesion({
      peticion: "tres clicks",
      modo: "conducir",
      destino: destinoLocal(),
      planificador,
      decisor,
      dobleEscDetector: detector,
    });
    expect(sesion.estado).toBe("parada-emergencia");
    expect(sesion.ordenesEjecutadas.length).toBeLessThan(3);
  });

  it("se pausa con entrada de usuario", async () => {
    const planificador = new PlanificadorFalso([
      "click #btn1",
      "click #btn2",
    ]);
    const decisor = new DecisorFalso({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    });
    const pausa = crearPausaDetector();
    pausa.activar(); // Usuario mueve ratón o tecla

    const sesion = await ejecutarSesion({
      peticion: "dos clicks",
      modo: "conducir",
      destino: destinoLocal(),
      planificador,
      decisor,
      pausaDetector: pausa,
    });
    expect(sesion.estado).toBe("pausada");
  });

  it("consulta al decisor antes de ejecutar cada orden", async () => {
    const planificador = new PlanificadorFalso(["click #btn", "done"]);
    const decisor = new DecisorFalso({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    });
    const consultas: string[] = [];
    const decisorEspia = {
      ...decisor,
      esParaMi: (ctx: unknown) => {
        consultas.push("esParaMi");
        return decisor.esParaMi(ctx);
      },
      yaHecho: (ctx: unknown) => {
        consultas.push("yaHecho");
        return decisor.yaHecho(ctx);
      },
      esRiesgoso: (ctx: unknown) => {
        consultas.push("esRiesgoso");
        return decisor.esRiesgoso(ctx);
      },
      planViejo: (ctx: unknown) => {
        consultas.push("planViejo");
        return decisor.planViejo(ctx);
      },
    };

    await ejecutarSesion({
      peticion: "click",
      modo: "conducir",
      destino: destinoLocal(),
      planificador,
      decisor: decisorEspia as DecisorFalso,
    });

    expect(consultas).toContain("esParaMi");
    expect(consultas).toContain("yaHecho");
    expect(consultas).toContain("esRiesgoso");
    expect(consultas).toContain("planViejo");
  });
});

describe("control-directo · sesion · reflejo instantáneo", () => {
  it("prueba primero las órdenes instantáneas antes del planificador", async () => {
    const ordenesInstantaneas = ["click", "type", "press", "scroll"];
    const planificador = new PlanificadorFalso(["click #btn", "done"]);
    const decisor = new DecisorFalso({
      esParaMi: true,
      yaHecho: false,
      esRiesgoso: false,
      planViejo: false,
    });

    const sesion = await ejecutarSesion({
      peticion: "click",
      modo: "conducir",
      destino: destinoLocal(),
      planificador,
      decisor,
      ordenesInstantaneas,
    });

    // Si la petición coincide con una orden instantánea, debería ejecutarse directamente
    expect(sesion.ordenesEjecutadas.length).toBeGreaterThan(0);
  });
});

describe("control-directo · sesion · siguienteEstado", () => {
  it("transiciona correctamente entre estados", () => {
    expect(siguienteEstado("iniciando", "planificando")).toBe("planificando");
    expect(siguienteEstado("planificando", "ejecutando")).toBe("ejecutando");
    expect(siguienteEstado("ejecutando", "completada")).toBe("completada");
    expect(siguienteEstado("ejecutando", "parada-emergencia")).toBe("parada-emergencia");
    expect(siguienteEstado("ejecutando", "pausada")).toBe("pausada");
    expect(siguienteEstado("pausada", "ejecutando")).toBe("ejecutando");
  });

  it("no permite transiciones inválidas", () => {
    expect(siguienteEstado("completada", "ejecutando")).toBe("completada");
    expect(siguienteEstado("parada-emergencia", "ejecutando")).toBe("parada-emergencia");
  });
});