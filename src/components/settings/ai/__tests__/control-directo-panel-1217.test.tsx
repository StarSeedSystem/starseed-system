import { describe, expect, it } from "vitest";
import {
  CONFIG_CONTROL_DIRECTO_POR_DEFECTO,
  activarPrivacidadControl,
  crearPerfilControl,
  leerPerfilControlCompartido,
  restaurarPerfilControl,
  serializarPerfilControl,
} from "../control-directo-panel";

describe("control directo · configuración", () => {
  it("arranca en ensayo, local y con solo esta neurona", () => {
    const config = CONFIG_CONTROL_DIRECTO_POR_DEFECTO;
    expect(Object.keys(config.capas)).toEqual(["reflejo", "decisor", "anclaje", "planificador"]);
    expect(config.modo).toBe("ensayo");
    expect(config.nadaSaleDelEquipo).toBe(true);
    expect(config.destinosPermitidos).toEqual(["esta-neurona"]);
    expect(config.medio).toBe("auto");
    expect(config.orbe).toEqual({ pulsar: "control-directo", mantener: "menu" });
  });

  it("mantiene todas las capas dentro del equipo cuando nada sale del equipo", () => {
    const config = activarPrivacidadControl(
      {
        ...CONFIG_CONTROL_DIRECTO_POR_DEFECTO,
        nadaSaleDelEquipo: false,
        capas: {
          ...CONFIG_CONTROL_DIRECTO_POR_DEFECTO.capas,
          planificador: { modelo: "astraura-158-nube", lugar: "nube" },
        },
      },
      true,
    );
    expect(Object.values(config.capas).every((capa) => capa.lugar === "local")).toBe(true);
    expect(config.capas.planificador.modelo).toBe("laya-local");
  });
});

describe("control directo · perfiles", () => {
  it("guarda, comparte y restaura un perfil sin perder su configuración", () => {
    const original = { ...CONFIG_CONTROL_DIRECTO_POR_DEFECTO, modo: "conducir" as const };
    const guardado = crearPerfilControl("Control local", original);
    const compartido = leerPerfilControlCompartido(serializarPerfilControl(guardado));
    expect(compartido).not.toBeNull();
    expect(restaurarPerfilControl(compartido!)).toEqual(original);
  });

  it("rechaza un perfil compartido que no es válido", () => {
    expect(leerPerfilControlCompartido("no es un perfil")).toBeNull();
    expect(leerPerfilControlCompartido('{"version":1}')).toBeNull();
  });
});
