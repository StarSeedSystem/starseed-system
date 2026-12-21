import { describe, it, expect } from "vitest";
import {
  tipoRiesgo,
  requiereConfirmacion,
  ModoCompuerta,
  NivelDestino,
  AccionControl,
  validarModo,
  validarNivelDestino,
  CompuertaDecision,
  pasarCompuerta,
} from "../compuerta";

describe("compuerta · tipoRiesgo", () => {
  it("clasifica 'enviar' como riesgo alto", () => {
    expect(tipoRiesgo("enviar")).toBe("alto");
  });

  it("clasifica 'borrar' como riesgo alto", () => {
    expect(tipoRiesgo("borrar")).toBe("alto");
  });

  it("clasifica 'pagar' como riesgo alto", () => {
    expect(tipoRiesgo("pagar")).toBe("alto");
  });

  it("clasifica 'comprar' como riesgo alto", () => {
    expect(tipoRiesgo("comprar")).toBe("alto");
  });

  it("clasifica 'escribir-credenciales' como riesgo alto", () => {
    expect(tipoRiesgo("escribir-credenciales")).toBe("alto");
  });

  it("clasifica 'cerrar-app' como riesgo alto", () => {
    expect(tipoRiesgo("cerrar-app")).toBe("alto");
  });

  it("clasifica 'cerrar-ventana' como riesgo alto", () => {
    expect(tipoRiesgo("cerrar-ventana")).toBe("alto");
  });

  it("clasifica 'cerrar-pestana' como riesgo alto", () => {
    expect(tipoRiesgo("cerrar-pestana")).toBe("alto");
  });

  it("clasifica acciones desconocidas como riesgo bajo", () => {
    expect(tipoRiesgo("click")).toBe("bajo");
    expect(tipoRiesgo("type")).toBe("bajo");
    expect(tipoRiesgo("scroll")).toBe("bajo");
    expect(tipoRiesgo("navegar")).toBe("bajo");
  });
});

describe("compuerta · requiereConfirmacion", () => {
  it("devuelve true para riesgo alto sin configuración de destino", () => {
    expect(requiereConfirmacion("enviar", {})).toBe(true);
    expect(requiereConfirmacion("borrar", {})).toBe(true);
    expect(requiereConfirmacion("pagar", {})).toBe(true);
  });

  it("respeta confirmacionPorDestino configurada como false", () => {
    expect(requiereConfirmacion("enviar", { confirmacionPorDestino: false })).toBe(false);
    expect(requiereConfirmacion("borrar", { confirmacionPorDestino: false })).toBe(false);
  });

  it("devuelve false para riesgo bajo", () => {
    expect(requiereConfirmacion("click", {})).toBe(false);
    expect(requiereConfirmacion("type", {})).toBe(false);
  });
});

describe("compuerta · validarModo", () => {
  it("acepta modos válidos", () => {
    expect(validarModo("ensayo")).toBe("ensayo");
    expect(validarModo("guia")).toBe("guia");
    expect(validarModo("fondo")).toBe("fondo");
    expect(validarModo("conducir")).toBe("conducir");
  });

  it("rechaza modo inválido", () => {
    expect(validarModo("inventado")).toBeNull();
    expect(validarModo("")).toBeNull();
  });
});

describe("compuerta · validarNivelDestino", () => {
  it("acepta niveles válidos", () => {
    expect(validarNivelDestino("ver")).toBe("ver");
    expect(validarNivelDestino("controlar")).toBe("controlar");
    expect(validarNivelDestino("modificar")).toBe("modificar");
    expect(validarNivelDestino("administrar")).toBe("administrar");
  });

  it("rechaza nivel inválido", () => {
    expect(validarNivelDestino("inventado")).toBeNull();
    expect(validarNivelDestino("")).toBeNull();
  });
});

describe("compuerta · pasarCompuerta - modo ensayo", () => {
  it("bloquea toda ejecución en modo ensayo", () => {
    const accion: AccionControl = { tipo: "click", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "ensayo", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("ensayo");
  });

  it("permite inspección en modo ensayo", () => {
    const accion: AccionControl = { tipo: "inspect", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "ensayo", nivelDestino: "ver" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.modo).toBe("ensayo");
  });
});

describe("compuerta · pasarCompuerta - modo guia", () => {
  it("permite señalar y tinta en modo guía", () => {
    const accion: AccionControl = { tipo: "point", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "guia", nivelDestino: "ver" });
    expect(decision.ejecutar).toBe(true);
    expect(decision.modo).toBe("guia");
  });

  it("permite tinta (circle, arrow, highlight) en modo guía", () => {
    expect(pasarCompuerta({ tipo: "circle", objetivo: "#btn" }, { modo: "guia", nivelDestino: "ver" }).ejecutar).toBe(true);
    expect(pasarCompuerta({ tipo: "arrow", objetivo: "#btn" }, { modo: "guia", nivelDestino: "ver" }).ejecutar).toBe(true);
    expect(pasarCompuerta({ tipo: "highlight", objetivo: "#btn" }, { modo: "guia", nivelDestino: "ver" }).ejecutar).toBe(true);
  });

  it("bloquea acciones de ejecución en modo guía", () => {
    const accion: AccionControl = { tipo: "click", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "guia", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("guía");
  });

  it("bloquea si nivel destino es solo 'ver' y acción no es de guía", () => {
    const accion: AccionControl = { tipo: "type", objetivo: "#input", texto: "hola" };
    const decision = pasarCompuerta(accion, { modo: "guia", nivelDestino: "ver" });
    expect(decision.ejecutar).toBe(false);
  });
});

describe("compuerta · pasarCompuerta - modo fondo", () => {
  it("permite acciones en modo fondo si nivel destino lo permite", () => {
    const accion: AccionControl = { tipo: "click", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "fondo", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(true);
    expect(decision.modo).toBe("fondo");
  });

  it("bloquea si nivel destino es 'ver' en modo fondo", () => {
    const accion: AccionControl = { tipo: "click", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "fondo", nivelDestino: "ver" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("Nivel");
  });
});

describe("compuerta · pasarCompuerta - modo conducir", () => {
  it("permite acciones en modo conducir si nivel destino lo permite", () => {
    const accion: AccionControl = { tipo: "click", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(true);
    expect(decision.modo).toBe("conducir");
  });

  it("pide confirmación para riesgo alto en modo conducir", () => {
    const accion: AccionControl = { tipo: "enviar", objetivo: "#form" };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.requiereConfirmacion).toBe(true);
    expect(decision.motivo).toContain("confirmación");
  });

  it("no pide confirmación si confirmacionPorDestino es false", () => {
    const accion: AccionControl = { tipo: "borrar", objetivo: "#item" };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar", confirmacionPorDestino: false });
    expect(decision.ejecutar).toBe(true);
    expect(decision.requiereConfirmacion).toBe(false);
  });
});

describe("compuerta · pasarCompuerta - campos de contraseña", () => {
  it("bloquea lectura de campos password", () => {
    const accion: AccionControl = { tipo: "inspect", objetivo: 'input[type="password"]' };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("contraseña");
  });

  it("bloquea escritura en campos password", () => {
    const accion: AccionControl = { tipo: "type", objetivo: 'input[type="password"]', texto: "secreto" };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("contraseña");
  });

  it("bloquea campos con autocomplete de contraseña o credenciales", () => {
    const accion: AccionControl = { tipo: "type", objetivo: 'input[autocomplete="current-password"]', texto: "secreto" };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar" });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("seguro");
  });
});

describe("compuerta · pasarCompuerta - parada de emergencia", () => {
  it("siempre bloquea si dobleEscActivo es true", () => {
    const accion: AccionControl = { tipo: "click", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar", dobleEscActivo: true });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("Esc");
  });

  it("siempre bloquea si entradaUsuarioActiva es true", () => {
    const accion: AccionControl = { tipo: "click", objetivo: "#btn" };
    const decision = pasarCompuerta(accion, { modo: "conducir", nivelDestino: "controlar", entradaUsuarioActiva: true });
    expect(decision.ejecutar).toBe(false);
    expect(decision.motivo).toContain("entrada");
  });
});

describe("compuerta · pasarCompuerta - nivel destino", () => {
  it("respeta jerarquía de niveles: ver < controlar < modificar < administrar", () => {
    const accionClick: AccionControl = { tipo: "click", objetivo: "#btn" };
    const accionType: AccionControl = { tipo: "type", objetivo: "#input", texto: "hola" };

    expect(pasarCompuerta(accionClick, { modo: "conducir", nivelDestino: "ver" }).ejecutar).toBe(false);
    expect(pasarCompuerta(accionClick, { modo: "conducir", nivelDestino: "controlar" }).ejecutar).toBe(true);
    expect(pasarCompuerta(accionClick, { modo: "conducir", nivelDestino: "modificar" }).ejecutar).toBe(true);
    expect(pasarCompuerta(accionClick, { modo: "conducir", nivelDestino: "administrar" }).ejecutar).toBe(true);
  });
});