import { describe, it, expect } from "vitest";
import {
  conectarCanalProyecto,
  desconectarCanalProyecto,
  conectarEstacionProyecto,
  vincularCerebroNodoProyecto,
  evaluarAccesoConexion,
  type EstacionConexion,
  type CanalConexion,
  type NeuronaNodoConexion,
  type ProyectoConexionesEstado,
} from "../proyectos-conexiones";
import type { Proyecto, ParticipanteProyecto } from "../proyectos-puro";

const proyectoBase: Proyecto = {
  id: "p1",
  ownerRef: { kind: "user", id: "u1" },
  nombre: "Proyecto Test",
  descripcion: "Test",
  tipo: "personal",
  visibilidad: "privada",
  slug: "test",
  version: 1,
  creadoEn: "2026-12-20",
  actualizadoEn: "2026-12-20",
  archivado: false,
  permisos: { lectura: [], escritura: [], admin: ["u1"] },
  participantes: [],
  areasTrabajo: [],
  hitos: [],
  ajustes: { notificaciones: true, calendario: true },
  disenoVinculado: null,
};

const proyectoPublico: Proyecto = {
  ...proyectoBase,
  id: "p2",
  visibilidad: "publica",
};

const participantesBase: ParticipanteProyecto[] = [
  { userId: "u2", rol: "editor", agregadoEn: "2026-12-20" },
  { userId: "u3", rol: "viewer", agregadoEn: "2026-12-20" },
];

const estadoInicial: ProyectoConexionesEstado = {
  proyectoId: "p1",
  canales: [],
  estaciones: [],
  cerebros: [],
  nodosNeuronas: [],
  permisoCompartir: "ver",
  capaCompartida: "starseed",
};

const canal: CanalConexion = { id: "canal-1", nombre: "Canal Test", tipo: "publica" };
const canalPrivado: CanalConexion = { id: "canal-2", nombre: "Canal Privado", tipo: "privada", grupoId: "g1" };
const estacionPublica: EstacionConexion = { id: "est-1", nombre: "Estación Pública", tipo: "publica", activo: true };
const estacionPrivada: EstacionConexion = { id: "est-2", nombre: "Estación Privada", tipo: "privada", activo: true };
const cerebro: NeuronaNodoConexion = { id: "cerebro-1", tipo: "cerebro", nombre: "Cerebro Test" };
const nodo: NeuronaNodoConexion = { id: "nodo-1", tipo: "nodo", nombre: "Nodo Test" };
const neurona: NeuronaNodoConexion = { id: "neurona-1", tipo: "neurona", nombre: "Neurona Test" };

describe("conectarCanalProyecto", () => {
  it("permite al dueño conectar un canal", () => {
    const resultado = conectarCanalProyecto(proyectoBase, participantesBase, "u1", canal, estadoInicial);
    expect(resultado.canales).toContain("canal-1");
  });

  it("permite a un editor conectar un canal", () => {
    const resultado = conectarCanalProyecto(proyectoBase, participantesBase, "u2", canal, estadoInicial);
    expect(resultado.canales).toContain("canal-1");
  });

  it("no permite a un viewer conectar un canal", () => {
    const resultado = conectarCanalProyecto(proyectoBase, participantesBase, "u3", canal, estadoInicial);
    expect(resultado.canales).not.toContain("canal-1");
  });

  it("no permite a un usuario sin permisos conectar un canal en proyecto privado", () => {
    const resultado = conectarCanalProyecto(proyectoBase, [], "u99", canal, estadoInicial);
    expect(resultado.canales).not.toContain("canal-1");
  });

  it("permite a cualquiera ver (y por tanto conectar) un canal en proyecto público", () => {
    const resultado = conectarCanalProyecto(proyectoPublico, [], "u99", canal, { ...estadoInicial, proyectoId: "p2" });
    expect(resultado.canales).toContain("canal-1");
  });

  it("no duplica el canal si ya está conectado", () => {
    const estadoConCanal = { ...estadoInicial, canales: ["canal-1"] };
    const resultado = conectarCanalProyecto(proyectoBase, participantesBase, "u1", canal, estadoConCanal);
    expect(resultado.canales.filter((c) => c === "canal-1")).toHaveLength(1);
  });
});

describe("desconectarCanalProyecto", () => {
  it("permite al dueño desconectar un canal", () => {
    const estadoConCanal = { ...estadoInicial, canales: ["canal-1", "canal-2"] };
    const resultado = desconectarCanalProyecto(proyectoBase, participantesBase, "u1", "canal-1", estadoConCanal);
    expect(resultado.canales).not.toContain("canal-1");
    expect(resultado.canales).toContain("canal-2");
  });

  it("permite a un editor desconectar un canal", () => {
    const estadoConCanal = { ...estadoInicial, canales: ["canal-1"] };
    const resultado = desconectarCanalProyecto(proyectoBase, participantesBase, "u2", "canal-1", estadoConCanal);
    expect(resultado.canales).not.toContain("canal-1");
  });

  it("no permite a un viewer desconectar un canal", () => {
    const estadoConCanal = { ...estadoInicial, canales: ["canal-1"] };
    const resultado = desconectarCanalProyecto(proyectoBase, participantesBase, "u3", "canal-1", estadoConCanal);
    expect(resultado.canales).toContain("canal-1");
  });

  it("no falla si el canal no existe", () => {
    const resultado = desconectarCanalProyecto(proyectoBase, participantesBase, "u1", "inexistente", estadoInicial);
    expect(resultado.canales).toEqual([]);
  });
});

describe("conectarEstacionProyecto", () => {
  it("permite al dueño conectar una estación pública", () => {
    const resultado = conectarEstacionProyecto(proyectoBase, participantesBase, "u1", estacionPublica, estadoInicial);
    expect(resultado.estaciones).toContain("est-1");
  });

  it("permite a un editor conectar una estación pública", () => {
    const resultado = conectarEstacionProyecto(proyectoBase, participantesBase, "u2", estacionPublica, estadoInicial);
    expect(resultado.estaciones).toContain("est-1");
  });

  it("permite al dueño conectar una estación privada a proyecto privado", () => {
    const resultado = conectarEstacionProyecto(proyectoBase, participantesBase, "u1", estacionPrivada, estadoInicial);
    expect(resultado.estaciones).toContain("est-2");
  });

  it("NO permite a un editor conectar una estación privada a proyecto privado", () => {
    const resultado = conectarEstacionProyecto(proyectoBase, participantesBase, "u2", estacionPrivada, estadoInicial);
    expect(resultado.estaciones).not.toContain("est-2");
  });

  it("permite a cualquiera conectar estación pública a proyecto público", () => {
    const resultado = conectarEstacionProyecto(proyectoPublico, [], "u99", estacionPublica, { ...estadoInicial, proyectoId: "p2" });
    expect(resultado.estaciones).toContain("est-1");
  });

  it("NO permite a no-dueno conectar estación privada a proyecto público", () => {
    const resultado = conectarEstacionProyecto(proyectoPublico, participantesBase, "u2", estacionPrivada, { ...estadoInicial, proyectoId: "p2" });
    expect(resultado.estaciones).not.toContain("est-2");
  });

  it("no duplica la estación si ya está conectada", () => {
    const estadoConEstacion = { ...estadoInicial, estaciones: ["est-1"] };
    const resultado = conectarEstacionProyecto(proyectoBase, participantesBase, "u1", estacionPublica, estadoConEstacion);
    expect(resultado.estaciones.filter((e) => e === "est-1")).toHaveLength(1);
  });
});

describe("vincularCerebroNodoProyecto", () => {
  it("permite al dueño vincular un cerebro", () => {
    const resultado = vincularCerebroNodoProyecto(proyectoBase, participantesBase, "u1", cerebro, estadoInicial);
    expect(resultado.cerebros).toContain("cerebro-1");
  });

  it("permite a un editor vincular un cerebro", () => {
    const resultado = vincularCerebroNodoProyecto(proyectoBase, participantesBase, "u2", cerebro, estadoInicial);
    expect(resultado.cerebros).toContain("cerebro-1");
  });

  it("permite al dueño vincular un nodo", () => {
    const resultado = vincularCerebroNodoProyecto(proyectoBase, participantesBase, "u1", nodo, estadoInicial);
    expect(resultado.nodosNeuronas).toContain("nodo-1");
  });

  it("permite al dueño vincular una neurona", () => {
    const resultado = vincularCerebroNodoProyecto(proyectoBase, participantesBase, "u1", neurona, estadoInicial);
    expect(resultado.nodosNeuronas).toContain("neurona-1");
  });

  it("no permite a un usuario sin permisos vincular", () => {
    const resultado = vincularCerebroNodoProyecto(proyectoBase, [], "u99", cerebro, estadoInicial);
    expect(resultado.cerebros).not.toContain("cerebro-1");
  });

  it("no duplica el cerebro si ya está vinculado", () => {
    const estadoConCerebro = { ...estadoInicial, cerebros: ["cerebro-1"] };
    const resultado = vincularCerebroNodoProyecto(proyectoBase, participantesBase, "u1", cerebro, estadoConCerebro);
    expect(resultado.cerebros.filter((c) => c === "cerebro-1")).toHaveLength(1);
  });

  it("no duplica el nodo si ya está vinculado", () => {
    const estadoConNodo = { ...estadoInicial, nodosNeuronas: ["nodo-1"] };
    const resultado = vincularCerebroNodoProyecto(proyectoBase, participantesBase, "u1", nodo, estadoConNodo);
    expect(resultado.nodosNeuronas.filter((n) => n === "nodo-1")).toHaveLength(1);
  });
});

describe("evaluarAccesoConexion", () => {
  it("el dueño tiene acceso total con nivel 'administrar'", () => {
    const resultado = evaluarAccesoConexion(proyectoBase, participantesBase, "u1", estadoInicial);
    expect(resultado.puedeAcceder).toBe(true);
    expect(resultado.nivelPermiso).toBe("administrar");
    expect(resultado.capa).toBe("starseed");
  });

  it("un editor tiene acceso con su nivel de permiso", () => {
    const resultado = evaluarAccesoConexion(proyectoBase, participantesBase, "u2", estadoInicial);
    expect(resultado.puedeAcceder).toBe(true);
    expect(resultado.nivelPermiso).toBe("editar");
  });

  it("un viewer tiene acceso con su nivel de permiso", () => {
    const resultado = evaluarAccesoConexion(proyectoBase, participantesBase, "u3", estadoInicial);
    expect(resultado.puedeAcceder).toBe(true);
    expect(resultado.nivelPermiso).toBe("ver");
  });

  it("un usuario sin participación NO tiene acceso a proyecto privado", () => {
    const resultado = evaluarAccesoConexion(proyectoBase, [], "u99", estadoInicial);
    expect(resultado.puedeAcceder).toBe(false);
    expect(resultado.nivelPermiso).toBe("ninguno");
  });

  it("un usuario sin participación SÍ tiene acceso a proyecto público (nivel 'ver')", () => {
    const resultado = evaluarAccesoConexion(proyectoPublico, [], "u99", { ...estadoInicial, proyectoId: "p2" });
    expect(resultado.puedeAcceder).toBe(true);
    expect(resultado.nivelPermiso).toBe("ver");
  });

  it("respeta la capa compartida del estado", () => {
    const estadoConCapa: ProyectoConexionesEstado = { ...estadoInicial, capaCompartida: "local" };
    const resultado = evaluarAccesoConexion(proyectoBase, participantesBase, "u1", estadoConCapa);
    expect(resultado.capa).toBe("local");
  });
});
