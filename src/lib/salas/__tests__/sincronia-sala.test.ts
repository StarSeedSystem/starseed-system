import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { crearSala, SincroniaSala, EstadoCompartido } from "../sincronia-sala";

describe("SincroniaSala - unitarios", () => {
  let sala: SincroniaSala;

  beforeEach(() => {
    sala = crearSala({ mapa: "test", maxClientes: 4 });
  });

  afterEach(() => {
    sala.cerrar();
  });

  describe("conexión y desconexión", () => {
    it("conecta cliente y aparece en lista", () => {
      sala.conectar("cliente-1");
      expect(sala.clientesSize).toBe(1);
      expect(sala.clientesMap.has("cliente-1")).toBe(true);
    });

    it("desconecta cliente y lo quita de lista", () => {
      sala.conectar("cliente-1");
      sala.desconectar("cliente-1");
      expect(sala.clientesSize).toBe(0);
      expect(sala.clientesMap.has("cliente-1")).toBe(false);
    });

    it("lanza error si sala llena", () => {
      sala.conectar("c1");
      sala.conectar("c2");
      sala.conectar("c3");
      sala.conectar("c4");
      expect(() => sala.conectar("c5")).toThrow("Sala llena");
    });

    it("lanza error si sala cerrada", () => {
      sala.cerrar();
      expect(() => sala.conectar("c1")).toThrow("Sala cerrada");
    });
  });

  describe("aplicarEntrada - mover", () => {
    beforeEach(() => {
      sala.conectar("cliente-1");
    });

    it("actualiza posición del cliente", () => {
      sala.aplicarEntrada("cliente-1", "mover", { x: 10, y: 20 });
      const estado = sala.obtenerEstadoCliente("cliente-1");
      expect(estado?.posicion).toEqual({ x: 10, y: 20 });
    });

    it("actualiza estado compartido", () => {
      sala.aplicarEntrada("cliente-1", "mover", { x: 10, y: 20 });
      const compartido = sala.obtenerEstadoCompartido();
      expect(compartido.posiciones["cliente-1"]).toEqual({ x: 10, y: 20 });
    });

    it("incrementa version del estado", () => {
      const v1 = sala.obtenerEstadoCompartido().version;
      sala.aplicarEntrada("cliente-1", "mover", { x: 1, y: 1 });
      const v2 = sala.obtenerEstadoCompartido().version;
      expect(v2).toBe(v1 + 1);
    });

    it("lanza error si cliente no existe", () => {
      expect(() => sala.aplicarEntrada("fantasma", "mover", { x: 0, y: 0 })).toThrow(
        "Cliente fantasma no conectado"
      );
    });
  });

  describe("aplicarEntrada - datos", () => {
    beforeEach(() => {
      sala.conectar("cliente-1");
    });

    it("actualiza datos del cliente", () => {
      sala.aplicarEntrada("cliente-1", "datos", { vida: 100, nivel: 5 });
      const estado = sala.obtenerEstadoCliente("cliente-1");
      expect(estado?.datos).toEqual({ vida: 100, nivel: 5 });
    });

    it("mergea datos con existentes", () => {
      sala.aplicarEntrada("cliente-1", "datos", { a: 1 });
      sala.aplicarEntrada("cliente-1", "datos", { b: 2 });
      const estado = sala.obtenerEstadoCliente("cliente-1");
      expect(estado?.datos).toEqual({ a: 1, b: 2 });
    });
  });

  describe("estado compartido", () => {
    it("incluye mapa configurado", () => {
      const compartido = sala.obtenerEstadoCompartido();
      expect(compartido.mapa).toBe("test");
    });

    it("incluye timestamp actualizado", () => {
      const antes = Date.now();
      sala.conectar("c1");
      const despues = Date.now();
      const compartido = sala.obtenerEstadoCompartido();
      expect(compartido.timestamp).toBeGreaterThanOrEqual(antes);
      expect(compartido.timestamp).toBeLessThanOrEqual(despues);
    });

    it("version empieza en 0", () => {
      expect(sala.obtenerEstadoCompartido().version).toBe(0);
    });
  });

  describe("suscribir", () => {
    it("notifica cambios de estado", () => {
      const llamados: EstadoCompartido[] = [];
      const desuscribir = sala.suscribir((e) => llamados.push(e));

      sala.conectar("c1");
      sala.aplicarEntrada("c1", "mover", { x: 5, y: 5 });

      expect(llamados.length).toBeGreaterThanOrEqual(2);
      desuscribir();
    });

    it("desuscribir funciona", () => {
      const llamados: EstadoCompartido[] = [];
      const desuscribir = sala.suscribir((e) => llamados.push(e));
      desuscribir();

      sala.conectar("c1");
      expect(llamados.length).toBe(0);
    });
  });

  describe("cerrar", () => {
    it("limpia todo estado", () => {
      sala.conectar("c1");
      sala.aplicarEntrada("c1", "mover", { x: 1, y: 1 });
      sala.cerrar();

      expect(sala.clientesSize).toBe(0);
      expect(sala.obtenerEstadoCompartido().posiciones).toEqual({});
    });

    it("lanza error en operaciones tras cerrar", () => {
      sala.cerrar();
      expect(() => sala.conectar("c1")).toThrow("Sala cerrada");
    });
  });
});