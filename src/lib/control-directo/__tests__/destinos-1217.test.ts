import { describe, it, expect } from "vitest";
import {
  TipoDestino,
  NivelPermiso,
  MedioTransporte,
  DestinoControl,
  PermisoDestino,
  validarTipoDestino,
  validarNivelPermiso,
  validarMedioTransporte,
  filtrarDestinosDisponibles,
  elegirMedioMasDirecto,
  permisoPermiteAccion,
  nodoPublicoSoloContenedorAislado,
  votoComunidadNoAnulaPermisoPersonal,
  colorNeuronaActuante,
  registrarSesionControl,
} from "../destinos";

describe("destinos · validarTipoDestino", () => {
  it("acepta tipos válidos de destino", () => {
    expect(validarTipoDestino("esta-neurona")).toBe("esta-neurona");
    expect(validarTipoDestino("neurona-cuenta")).toBe("neurona-cuenta");
    expect(validarTipoDestino("nodo-publico")).toBe("nodo-publico");
    expect(validarTipoDestino("nodo-privado")).toBe("nodo-privado");
    expect(validarTipoDestino("servidor-publico")).toBe("servidor-publico");
    expect(validarTipoDestino("servidor-privado")).toBe("servidor-privado");
  });

  it("rechaza tipo inválido", () => {
    expect(validarTipoDestino("inventado")).toBeNull();
    expect(validarTipoDestino("")).toBeNull();
  });
});

describe("destinos · validarNivelPermiso", () => {
  it("acepta niveles válidos reutilizando control remoto", () => {
    expect(validarNivelPermiso("ver")).toBe("ver");
    expect(validarNivelPermiso("guiar")).toBe("guiar");
    expect(validarNivelPermiso("actuar")).toBe("actuar");
    expect(validarNivelPermiso("terminal")).toBe("terminal");
    expect(validarNivelPermiso("ajustes")).toBe("ajustes");
  });

  it("rechaza nivel inválido", () => {
    expect(validarNivelPermiso("inventado")).toBeNull();
    expect(validarNivelPermiso("")).toBeNull();
  });
});

describe("destinos · validarMedioTransporte", () => {
  it("acepta medios válidos", () => {
    expect(validarMedioTransporte("bluetooth")).toBe("bluetooth");
    expect(validarMedioTransporte("wifi-direct")).toBe("wifi-direct");
    expect(validarMedioTransporte("red-local")).toBe("red-local");
    expect(validarMedioTransporte("capa")).toBe("capa");
    expect(validarMedioTransporte("servidor")).toBe("servidor");
  });

  it("rechaza medio inválido", () => {
    expect(validarMedioTransporte("inventado")).toBeNull();
    expect(validarMedioTransporte("")).toBeNull();
  });
});

describe("destinos · DestinoControl", () => {
  it("crea destino para esta neurona", () => {
    const destino: DestinoControl = {
      id: "local",
      tipo: "esta-neurona",
      nombre: "Esta neurona",
      color: "#00F0FF",
      nivelPermiso: "actuar",
      medioPreferido: "capa",
      requiereConsentimiento: false,
    };
    expect(destino.tipo).toBe("esta-neurona");
    expect(destino.requiereConsentimiento).toBe(false);
  });

  it("crea destino para neurona de la cuenta", () => {
    const destino: DestinoControl = {
      id: "neurona-123",
      tipo: "neurona-cuenta",
      nombre: "Neurona del salón",
      color: "#FFBF00",
      nivelPermiso: "guiar",
      medioPreferido: "wifi-direct",
      requiereConsentimiento: true,
    };
    expect(destino.tipo).toBe("neurona-cuenta");
    expect(destino.requiereConsentimiento).toBe(true);
  });

  it("crea destino para nodo público", () => {
    const destino: DestinoControl = {
      id: "nodo-publico-1",
      tipo: "nodo-publico",
      nombre: "Nodo comunidad Madrid",
      color: "#10B981",
      nivelPermiso: "ver",
      medioPreferido: "servidor",
      requiereConsentimiento: true,
      soloContenedorAislado: true,
    };
    expect(destino.soloContenedorAislado).toBe(true);
  });

  it("crea destino para servidor privado", () => {
    const destino: DestinoControl = {
      id: "servidor-privado-1",
      tipo: "servidor-privado",
      nombre: "Mi servidor casero",
      color: "#DC143C",
      nivelPermiso: "terminal",
      medioPreferido: "red-local",
      requiereConsentimiento: false,
    };
    expect(destino.tipo).toBe("servidor-privado");
  });
});

describe("destinos · filtrarDestinosDisponibles", () => {
  const destinosBase: DestinoControl[] = [
    { id: "local", tipo: "esta-neurona", nombre: "Esta neurona", color: "#00F0FF", nivelPermiso: "actuar", medioPreferido: "capa", requiereConsentimiento: false },
    { id: "n1", tipo: "neurona-cuenta", nombre: "Neurona 1", color: "#FFBF00", nivelPermiso: "guiar", medioPreferido: "wifi-direct", requiereConsentimiento: true },
    { id: "np1", tipo: "nodo-publico", nombre: "Nodo público", color: "#10B981", nivelPermiso: "ver", medioPreferido: "servidor", requiereConsentimiento: true, soloContenedorAislado: true },
    { id: "sp1", tipo: "servidor-privado", nombre: "Servidor privado", color: "#DC143C", nivelPermiso: "terminal", medioPreferido: "red-local", requiereConsentimiento: false },
  ];

  it("filtra por tipo de destino", () => {
    const resultado = filtrarDestinosDisponibles(destinosBase, { tipo: "neurona-cuenta" });
    expect(resultado).toHaveLength(1);
    expect(resultado[0].id).toBe("n1");
  });

  it("filtra por nivel de permiso mínimo", () => {
    const resultado = filtrarDestinosDisponibles(destinosBase, { nivelMinimo: "actuar" });
    expect(resultado).toHaveLength(2);
    expect(resultado.map((d) => d.id)).toEqual(["local", "sp1"]);
  });

  it("filtra por medio disponible", () => {
    const resultado = filtrarDestinosDisponibles(destinosBase, { mediosDisponibles: ["wifi-direct", "capa"] });
    expect(resultado).toHaveLength(2);
    expect(resultado.map((d) => d.id)).toEqual(["local", "n1"]);
  });

  it("devuelve todos si no hay filtros", () => {
    const resultado = filtrarDestinosDisponibles(destinosBase, {});
    expect(resultado).toHaveLength(4);
  });
});

describe("destinos · elegirMedioMasDirecto", () => {
  it("elige bluetooth si está disponible y ambos lo soportan", () => {
    const medio = elegirMedioMasDirecto(["bluetooth", "wifi-direct", "red-local"], ["bluetooth", "wifi-direct"]);
    expect(medio).toBe("bluetooth");
  });

  it("elige wifi-direct si bluetooth no está disponible", () => {
    const medio = elegirMedioMasDirecto(["wifi-direct", "red-local", "capa"], ["wifi-direct", "red-local"]);
    expect(medio).toBe("wifi-direct");
  });

  it("elige red-local si wifi-direct no está disponible", () => {
    const medio = elegirMedioMasDirecto(["red-local", "capa", "servidor"], ["red-local", "capa"]);
    expect(medio).toBe("red-local");
  });

  it("elige capa si solo queda esa", () => {
    const medio = elegirMedioMasDirecto(["capa", "servidor"], ["capa"]);
    expect(medio).toBe("capa");
  });

  it("devuelve null si no hay medio común", () => {
    const medio = elegirMedioMasDirecto(["bluetooth"], ["wifi-direct"]);
    expect(medio).toBeNull();
  });

  it("respeta medio fijado manualmente", () => {
    const medio = elegirMedioMasDirecto(["bluetooth", "wifi-direct", "red-local"], ["bluetooth", "wifi-direct", "red-local"], "red-local");
    expect(medio).toBe("red-local");
  });
});

describe("destinos · permisoPermiteAccion", () => {
  it("permite ver con nivel ver", () => {
    expect(permisoPermiteAccion("ver", "ver")).toBe(true);
  });

  it("permite guiar con nivel guiar", () => {
    expect(permisoPermiteAccion("guiar", "guiar")).toBe(true);
    expect(permisoPermiteAccion("guiar", "ver")).toBe(true);
  });

  it("permite actuar con nivel actuar", () => {
    expect(permisoPermiteAccion("actuar", "actuar")).toBe(true);
    expect(permisoPermiteAccion("actuar", "guiar")).toBe(true);
    expect(permisoPermiteAccion("actuar", "ver")).toBe(true);
  });

  it("permite terminal con nivel terminal", () => {
    expect(permisoPermiteAccion("terminal", "terminal")).toBe(true);
    expect(permisoPermiteAccion("terminal", "actuar")).toBe(true);
    expect(permisoPermiteAccion("terminal", "guiar")).toBe(true);
    expect(permisoPermiteAccion("terminal", "ver")).toBe(true);
  });

  it("permite ajustes con nivel ajustes", () => {
    expect(permisoPermiteAccion("ajustes", "ajustes")).toBe(true);
    expect(permisoPermiteAccion("ajustes", "terminal")).toBe(true);
    expect(permisoPermiteAccion("ajustes", "actuar")).toBe(true);
    expect(permisoPermiteAccion("ajustes", "guiar")).toBe(true);
    expect(permisoPermiteAccion("ajustes", "ver")).toBe(true);
  });

  it("deniega acción si nivel insuficiente", () => {
    expect(permisoPermiteAccion("ver", "guiar")).toBe(false);
    expect(permisoPermiteAccion("ver", "actuar")).toBe(false);
    expect(permisoPermiteAccion("ver", "terminal")).toBe(false);
    expect(permisoPermiteAccion("ver", "ajustes")).toBe(false);
    expect(permisoPermiteAccion("guiar", "actuar")).toBe(false);
    expect(permisoPermiteAccion("guiar", "terminal")).toBe(false);
    expect(permisoPermiteAccion("guiar", "ajustes")).toBe(false);
    expect(permisoPermiteAccion("actuar", "terminal")).toBe(false);
    expect(permisoPermiteAccion("actuar", "ajustes")).toBe(false);
    expect(permisoPermiteAccion("terminal", "ajustes")).toBe(false);
  });
});

describe("destinos · nodoPublicoSoloContenedorAislado", () => {
  it("devuelve true para nodo público", () => {
    const destino: DestinoControl = {
      id: "np1",
      tipo: "nodo-publico",
      nombre: "Nodo público",
      color: "#10B981",
      nivelPermiso: "ver",
      medioPreferido: "servidor",
      requiereConsentimiento: true,
      soloContenedorAislado: true,
    };
    expect(nodoPublicoSoloContenedorAislado(destino)).toBe(true);
  });

  it("devuelve false para otros tipos", () => {
    expect(nodoPublicoSoloContenedorAislado({ ...destinoBase, tipo: "neurona-cuenta" })).toBe(false);
    expect(nodoPublicoSoloContenedorAislado({ ...destinoBase, tipo: "servidor-privado" })).toBe(false);
  });
});

describe("destinos · votoComunidadNoAnulaPermisoPersonal", () => {
  it("devuelve true: el permiso del dueño prevalece", () => {
    const destino: DestinoControl = {
      id: "np1",
      tipo: "nodo-publico",
      nombre: "Nodo público",
      color: "#10B981",
      nivelPermiso: "ver",
      medioPreferido: "servidor",
      requiereConsentimiento: true,
      soloContenedorAislado: true,
    };
    expect(votoComunidadNoAnulaPermisoPersonal(destino, "ver")).toBe(true);
  });

  it("devuelve false si el dueño no dio permiso", () => {
    const destino: DestinoControl = {
      id: "np1",
      tipo: "nodo-publico",
      nombre: "Nodo público",
      color: "#10B981",
      nivelPermiso: "ver",
      medioPreferido: "servidor",
      requiereConsentimiento: true,
      soloContenedorAislado: true,
    };
    expect(votoComunidadNoAnulaPermisoPersonal(destino, "actuar")).toBe(false);
  });
});

describe("destinos · colorNeuronaActuante", () => {
  it("devuelve el color de la neurona que actúa", () => {
    const destino: DestinoControl = {
      id: "n1",
      tipo: "neurona-cuenta",
      nombre: "Neurona salón",
      color: "#FFBF00",
      nivelPermiso: "actuar",
      medioPreferido: "wifi-direct",
      requiereConsentimiento: true,
    };
    expect(colorNeuronaActuante(destino)).toBe("#FFBF00");
  });
});

describe("destinos · registrarSesionControl", () => {
  it("genera registro con datos de la sesión", () => {
    const destino: DestinoControl = {
      id: "n1",
      tipo: "neurona-cuenta",
      nombre: "Neurona salón",
      color: "#FFBF00",
      nivelPermiso: "actuar",
      medioPreferido: "wifi-direct",
      requiereConsentimiento: true,
    };
    const registro = registrarSesionControl(destino, "actuar", "wifi-direct");
    expect(registro.destinoId).toBe("n1");
    expect(registro.destinoTipo).toBe("neurona-cuenta");
    expect(registro.nivelPermiso).toBe("actuar");
    expect(registro.medioUsado).toBe("wifi-direct");
    expect(registro.colorNeurona).toBe("#FFBF00");
    expect(registro.timestamp).toBeDefined();
  });
});

const destinoBase: DestinoControl = {
  id: "base",
  tipo: "neurona-cuenta",
  nombre: "Base",
  color: "#00F0FF",
  nivelPermiso: "ver",
  medioPreferido: "capa",
  requiereConsentimiento: false,
};