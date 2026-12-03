import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { crearSala, SincroniaSala, EstadoCompartido } from "../sincronia-sala";
import {
  crearBot,
  botPaso,
  botEspera,
  botAsercion,
  obtenerEstadoCompartido,
} from "./bots";
import { caosRed, hayCaosActivo, obtenerConfigCaos } from "./caos-red";
import { mutationTwin, desactivarFix, activarFix, verificarMutationTwins, obtenerEstadoMutationTwins } from "./mutation-twins";

describe("coop-qa: sincronía de sala 2 clientes", () => {
  let sala: SincroniaSala;
  let botA: ReturnType<typeof crearBot>;
  let botB: ReturnType<typeof crearBot>;

  beforeEach(() => {
    sala = crearSala({ mapa: "prueba", maxClientes: 2 });
    sala.conectar("cliente-A");
    sala.conectar("cliente-B");
    botA = crearBot(sala, "cliente-A");
    botB = crearBot(sala, "cliente-B");
  });

  afterEach(() => {
    sala.cerrar();
  });

  it("conexión inicial: 2 clientes en sala", async () => {
    await botAsercion(botA, () => sala.clientesSize === 2, "2 clientes conectados");
    await botAsercion(botB, () => sala.clientesSize === 2, "2 clientes conectados");
  });

  it("estado compartido coherente tras movimiento", async () => {
    await botAsercion(botA, () => sala.clientesSize === 2, "2 clientes conectados");
    await botAsercion(botB, () => sala.clientesSize === 2, "2 clientes conectados");

    await botPaso(botA, "mover", { x: 10, y: 20 });

    await botEspera(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"]?.x === 10,
      2000
    );

    await botAsercion(
      botA,
      () => obtenerEstadoCompartido(botA).posiciones["cliente-A"].x === 10,
      "cliente-A ve su posición"
    );
    await botAsercion(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"].x === 10,
      "cliente-B ve posición de cliente-A"
    );
  });

  it("mutation twin: sincronía de posición", async () =>
    mutationTwin("sincronia-posicion", async () => {
      await botPaso(botA, "mover", { x: 5, y: 5 });
      await botEspera(
        botB,
        () => obtenerEstadoCompartido(botB).posiciones["cliente-A"]?.x === 5,
        1000
      );
      await botAsercion(
        botB,
        () => obtenerEstadoCompartido(botB).posiciones["cliente-A"].x === 5,
        "posición sincronizada"
      );
    }));

  it("movimientos consecutivos mantienen coherencia", async () => {
    const posiciones = [
      { x: 1, y: 1 },
      { x: 2, y: 3 },
      { x: 5, y: 8 },
      { x: 13, y: 21 },
    ];

    for (const pos of posiciones) {
      await botPaso(botA, "mover", pos);
      await botEspera(
        botB,
        () => obtenerEstadoCompartido(botB).posiciones["cliente-A"]?.x === pos.x,
        1000
      );
      await botAsercion(
        botB,
        () => obtenerEstadoCompartido(botB).posiciones["cliente-A"].x === pos.x,
        `posición ${pos.x},${pos.y} sincronizada`
      );
    }
  });

  it("datos de cliente se sincronizan", async () => {
    await botPaso(botA, "datos", { vida: 100, arma: "espada" });
    await botEspera(
      botB,
      () => sala.obtenerEstadoCliente("cliente-A")?.datos.vida === 100,
      1000
    );
    await botAsercion(
      botB,
      () => sala.obtenerEstadoCliente("cliente-A")?.datos.arma === "espada",
      "datos sincronizados"
    );
  });
});

describe("coop-qa: con lag y pérdida (caos de red)", () => {
  let sala: SincroniaSala;
  let botA: ReturnType<typeof crearBot>;
  let botB: ReturnType<typeof crearBot>;
  let limpiarCaos: () => void;

  beforeEach(() => {
    sala = crearSala({ mapa: "prueba", maxClientes: 2 });
    sala.conectar("cliente-A");
    sala.conectar("cliente-B");
    botA = crearBot(sala, "cliente-A");
    botB = crearBot(sala, "cliente-B");
  });

  afterEach(() => {
    if (limpiarCaos) limpiarCaos();
    sala.cerrar();
  });

  it("mantiene coherencia con 150ms latencia / 5% pérdida", async () => {
    limpiarCaos = caosRed({ latenciaMs: 150, perdidaPct: 5, duplicadosPct: 1 });

    await botPaso(botA, "mover", { x: 100, y: 100 });
    await botEspera(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"]?.x === 100,
      5000
    );
    await botAsercion(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"].x === 100,
      "posición sincronizada bajo lag"
    );
  });

  it("reordena mensajes y mantiene estado final correcto", async () => {
    limpiarCaos = caosRed({ latenciaMs: 50, reordenPct: 30 });

    await botPaso(botA, "mover", { x: 10, y: 10 });
    await botPaso(botA, "mover", { x: 20, y: 20 });
    await botPaso(botA, "mover", { x: 30, y: 30 });

    await botEspera(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"]?.x === 30,
      5000
    );
    await botAsercion(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"].x === 30,
      "estado final correcto tras reorden"
    );
  });

  it("duplicados no corrompen estado", async () => {
    limpiarCaos = caosRed({ duplicadosPct: 50 });

    await botPaso(botA, "mover", { x: 50, y: 50 });
    await botEspera(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"]?.x === 50,
      3000
    );
    await botAsercion(
      botB,
      () => obtenerEstadoCompartido(botB).posiciones["cliente-A"].x === 50,
      "sin corrupción por duplicados"
    );
  });
});

describe("coop-qa: mutation twins verification", () => {
  it("mutation twin registrado correctamente", () => {
    const twins = obtenerEstadoMutationTwins();
    expect(twins.length).toBeGreaterThan(0);
    expect(twins[0].nombreFix).toBe("sincronia-posicion");
  });
});

describe("coop-qa: aislamiento entre tests", () => {
  it("cada test tiene su propia sala", async () => {
    const sala1 = crearSala({ mapa: "a", maxClientes: 2 });
    const sala2 = crearSala({ mapa: "b", maxClientes: 2 });

    sala1.conectar("c1");
    sala2.conectar("c1");

    expect(sala1.clientesSize).toBe(1);
    expect(sala2.clientesSize).toBe(1);
    expect(sala1.estadoCompartidoActual.mapa).toBe("a");
    expect(sala2.estadoCompartidoActual.mapa).toBe("b");

    sala1.cerrar();
    sala2.cerrar();
  });

  it("caos de red se limpia entre tests", () => {
    const limpiar1 = caosRed({ latenciaMs: 100 });
    expect(hayCaosActivo()).toBe(true);
    limpiar1();
    expect(hayCaosActivo()).toBe(false);

    const limpiar2 = caosRed({ perdidaPct: 10 });
    expect(obtenerConfigCaos()?.perdidaPct).toBe(10);
    limpiar2();
    expect(hayCaosActivo()).toBe(false);
  });
});