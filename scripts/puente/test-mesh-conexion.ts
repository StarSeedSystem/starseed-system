import { describe, it, expect } from "vitest";
import {
  construirResultadoConexion,
  estadoConectividadSimple,
  validarEstadoSalud,
  filtrarTransportesActivos,
  calcularLatenciaMedia,
  type EstadosRed,
  type ResultadoConexion,
  type TransporteVivo,
} from "./mesh-conexion";

describe("mesh-conexion", () => {
  describe("construirResultadoConexion", () => {
    it("devuelve 'online-mesh' cuando WiFi y mesh están activos", () => {
      const estados: EstadosRed = {
        wifi: { activo: true, detalles: "Conectado", latenciaMs: 50 },
        mesh: { activo: true, nodosConectados: 3, detalles: "3 nodos conectados" },
        bluetooth: true,
        daemon: false,
        simulador: false,
      };
      const resultado = construirResultadoConexion(estados);

      expect(resultado.conectividad).toBe("online-mesh");
      expect(resultado.nodosMesh).toBe(3);
      expect(resultado.latenciaMs).toBe(50);
      expect(resultado.salud).toBe("alta");
      expect(resultado.errores).toEqual([]);
    });

    it("devuelve 'online-wifi' cuando solo WiFi está activo", () => {
      const estados: EstadosRed = {
        wifi: { activo: true, detalles: "Conectado", latenciaMs: 120 },
        mesh: { activo: false, nodosConectados: 0 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      const resultado = construirResultadoConexion(estados);

      expect(resultado.conectividad).toBe("online-wifi");
      expect(resultado.nodosMesh).toBe(0);
      expect(resultado.salud).toBe("media");
    });

    it("devuelve 'offline' cuando nada está activo", () => {
      const estados: EstadosRed = {
        wifi: { activo: false },
        mesh: { activo: false, nodosConectados: 0 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      const errores = ["WiFi no disponible", "Sin conexión mesh"];
      const resultado = construirResultadoConexion(estados, errores);

      expect(resultado.conectividad).toBe("offline");
      expect(resultado.salud).toBe("baja");
      expect(resultado.errores).toEqual(errores);
    });

    it("incluye transportes activos correctamente", () => {
      const estados: EstadosRed = {
        wifi: { activo: true, detalles: "Conectado" },
        mesh: { activo: true, nodosConectados: 2 },
        bluetooth: true,
        daemon: true,
        simulador: false,
      };
      const resultado = construirResultadoConexion(estados);

      const activos = resultado.transportesActivos.filter((t: TransporteVivo) => t.activo);
      expect(activos.map((t: TransporteVivo) => t.tipo)).toEqual(["wifi", "mesh", "bluetooth", "daemon"]);
    });
  });

  describe("determinarSalud", () => {
    it("retorna 'alta' para mesh con 3+ nodos y baja latencia", () => {
      const estados: EstadosRed = {
        wifi: { activo: true, latenciaMs: 50 },
        mesh: { activo: true, nodosConectados: 3 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      const resultado = construirResultadoConexion(estados);
      expect(resultado.salud).toBe("alta");
    });

    it("retorna 'media' para mesh con 1+ nodo", () => {
      const estados: EstadosRed = {
        wifi: { activo: true, latenciaMs: 150 },
        mesh: { activo: true, nodosConectados: 1 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      const resultado = construirResultadoConexion(estados);
      expect(resultado.salud).toBe("media");
    });

    it("retorna 'baja' para WiFi con latencia alta", () => {
      const estados: EstadosRed = {
        wifi: { activo: true, latenciaMs: 600 },
        mesh: { activo: false, nodosConectados: 0 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      const resultado = construirResultadoConexion(estados);
      expect(resultado.salud).toBe("baja");
    });

    it("retorna 'baja' para offline", () => {
      const estados: EstadosRed = {
        wifi: { activo: false },
        mesh: { activo: false, nodosConectados: 0 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      const resultado = construirResultadoConexion(estados);
      expect(resultado.salud).toBe("baja");
    });
  });

  describe("estadoConectividadSimple", () => {
    it("retorna 'desconectado' para estado offline", () => {
      const resultado: ResultadoConexion = {
        conectividad: "offline",
        transportesActivos: [],
        nodosMesh: 0,
        latenciaMs: null,
        salud: "baja",
        errores: ["Sin conexión"],
      };
      const simple = estadoConectividadSimple(resultado);
      expect(simple.estado).toBe("desconectado");
    });

    it("retorna 'conectado' con mensaje de nodos mesh", () => {
      const resultado: ResultadoConexion = {
        conectividad: "online-mesh",
        transportesActivos: [],
        nodosMesh: 5,
        latenciaMs: 45,
        salud: "alta",
        errores: [],
      };
      const simple = estadoConectividadSimple(resultado);
      expect(simple.estado).toBe("conectado");
      expect(simple.mensaje).toContain("5 nodos");
    });

    it("retorna 'conectado' para WiFi sin mesh", () => {
      const resultado: ResultadoConexion = {
        conectividad: "online-wifi",
        transportesActivos: [],
        nodosMesh: 0,
        latenciaMs: 100,
        salud: "alta",
        errores: [],
      };
      const simple = estadoConectividadSimple(resultado);
      expect(simple.estado).toBe("conectado");
      expect(simple.mensaje).toContain("internet");
    });
  });

  describe("validarEstadoSalud", () => {
    it("retorna true para 'alta'", () => {
      expect(validarEstadoSalud("alta")).toBe(true);
    });

    it("retorna true para 'media'", () => {
      expect(validarEstadoSalud("media")).toBe(true);
    });

    it("retorna false para 'baja'", () => {
      expect(validarEstadoSalud("baja")).toBe(false);
    });
  });

  describe("filtrarTransportesActivos", () => {
    it("filtra solo los transportes marcados como activos", () => {
      const transportes: TransporteVivo[] = [
        { tipo: "wifi", activo: true, detalles: "Conectado" },
        { tipo: "mesh", activo: false },
        { tipo: "bluetooth", activo: true },
        { tipo: "daemon", activo: false },
        { tipo: "simulador", activo: false },
      ];
      const activos = filtrarTransportesActivos(transportes);
      expect(activos.map((t) => t.tipo)).toEqual(["wifi", "bluetooth"]);
    });
  });

  describe("calcularLatenciaMedia", () => {
    it("retorna null cuando no hay latencias", () => {
      const estados: EstadosRed = {
        wifi: { activo: false },
        mesh: { activo: false, nodosConectados: 0 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      expect(calcularLatenciaMedia(estados)).toBeNull();
    });

    it("retorna la latencia WiFi cuando está disponible", () => {
      const estados: EstadosRed = {
        wifi: { activo: true, latenciaMs: 85 },
        mesh: { activo: false, nodosConectados: 0 },
        bluetooth: false,
        daemon: false,
        simulador: false,
      };
      expect(calcularLatenciaMedia(estados)).toBe(85);
    });
  });
});