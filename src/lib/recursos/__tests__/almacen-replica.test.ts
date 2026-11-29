import { describe, it, expect } from "vitest";
import {
  clasificarPrincipal,
  estadoReplica,
  puedeBorrar,
  type ManifiestoConCopias,
  type Copia,
} from "../almacen-replica";
import { TipoAlmacen } from "../../almacenes/modelo";

describe("almacen-replica.ts", () => {
  const almacenesPorId = new Map<string, { tipo: TipoAlmacen; nombre: string }>();
  almacenesPorId.set("almacen-1", { tipo: TipoAlmacen.DISCO_INTERNO, nombre: "Disco interno" });
  almacenesPorId.set("almacen-2", { tipo: TipoAlmacen.NUBE, nombre: "Nube" });
  almacenesPorId.set("almacen-3", { tipo: TipoAlmacen.EXTRAIBLE, nombre: "USB" });

  const manifiestoBase: ManifiestoConCopias = {
    versionFormato: 1,
    idVolumen: "vol-123",
    numeroSerie: "SN-456",
    dueño: "cuenta-owner",
    cerebros: [],
    partes: {},
    cifrado: true,
    algoritmosCifrado: ["AES-GCM-256"],
    fechaCreacion: "2026-11-29T00:00:00Z",
    fechaActualizacion: "2026-11-29T00:00:00Z",
  };

  describe("clasificarPrincipal", () => {
    it("devuelve esPrincipal=true cuando la ruta de origen es local (empieza con /Users/)", () => {
      const manifiesto = { ...manifiestoBase, rutaOrigen: "/Users/alex/Documents/cerebro" };
      const resultado = clasificarPrincipal(manifiesto, almacenesPorId);
      expect(resultado.esPrincipal).toBe(true);
    });

    it("devuelve esPrincipal=false cuando la ruta de origen es remota", () => {
      const manifiesto = { ...manifiestoBase, rutaOrigen: "https://nube.com/cerebro" };
      const resultado = clasificarPrincipal(manifiesto, almacenesPorId);
      expect(resultado.esPrincipal).toBe(false);
    });

    it("devuelve esPrincipal=false cuando no hay ruta de origen", () => {
      const resultado = clasificarPrincipal(manifiestoBase, almacenesPorId);
      expect(resultado.esPrincipal).toBe(false);
    });
  });

  describe("estadoReplica", () => {
    it("devuelve esPrincipal=true para ruta local sin copias", () => {
      const manifiesto = { ...manifiestoBase, rutaOrigen: "/Users/alex/cerebro", copias: [] };
      const estado = estadoReplica(manifiesto, almacenesPorId);
      expect(estado.esPrincipal).toBe(true);
      expect(estado.copiasVerificadas).toEqual([]);
    });

    it("cuenta copias verificadas y distingue otra copia en medio distinto", () => {
      const copias: Copia[] = [
        { almacenId: "almacen-1", almacenTipo: TipoAlmacen.DISCO_INTERNO, rutaEnAlmacen: "/cerebro", verificada: true },
        { almacenId: "almacen-2", almacenTipo: TipoAlmacen.NUBE, rutaEnAlmacen: "/cerebro", verificada: true },
      ];
      const manifiesto = { ...manifiestoBase, copias };
      const estado = estadoReplica(manifiesto, almacenesPorId);
      expect(estado.copiasVerificadas).toHaveLength(2);
      expect(estado.tieneCopiaVerificadaEnMedioDistinto).toBe(true);
    });

    it("marca como fijado cuando el manifiesto lo tiene", () => {
      const manifiesto = { ...manifiestoBase, rutaOrigen: "/Users/alex/cerebro", fijada: true };
      const estado = estadoReplica(manifiesto, almacenesPorId);
      expect(estado.estaFijada).toBe(true);
    });

    it("devuelve medioPrincipal='disk' para origen local", () => {
      const manifiesto = { ...manifiestoBase, rutaOrigen: "/Users/alex/cerebro" };
      const estado = estadoReplica(manifiesto, almacenesPorId);
      expect(estado.medioPrincipal).toBe("disk");
    });

    it("devuelve medioPrincipal='remote' para origen remoto sin copias verificadas", () => {
      const manifiesto = { ...manifiestoBase, rutaOrigen: "https://nube.com/cerebro", copias: [] };
      const estado = estadoReplica(manifiesto, almacenesPorId);
      expect(estado.esPrincipal).toBe(false);
      expect(estado.medioPrincipal).toBe("remote");
    });
  });

  describe("puedeBorrar", () => {
    it("devuelve false con motivo cuando es principal (ruta local)", () => {
      const manifiesto = { ...manifiestoBase, rutaOrigen: "/Users/alex/cerebro" };
      const resultado = puedeBorrar(manifiesto, almacenesPorId);
      expect(resultado.puedeBorrar).toBe(false);
      expect(resultado.motivo).toContain("principal");
    });

    it("devuelve false con motivo cuando está fijado", () => {
      const manifiesto = {
        ...manifiestoBase,
        rutaOrigen: "https://nube.com/cerebro",
        fijada: true,
      };
      const resultado = puedeBorrar(manifiesto, almacenesPorId);
      expect(resultado.puedeBorrar).toBe(false);
      expect(resultado.motivo).toContain("fijado");
    });

    it("devuelve false con motivo cuando no hay otra copia verificada", () => {
      const manifiesto = {
        ...manifiestoBase,
        rutaOrigen: "https://nube.com/cerebro",
        copias: [
          { almacenId: "almacen-1", almacenTipo: TipoAlmacen.DISCO_INTERNO, rutaEnAlmacen: "/cerebro", verificada: false },
        ],
      };
      const resultado = puedeBorrar(manifiesto, almacenesPorId);
      expect(resultado.puedeBorrar).toBe(false);
      expect(resultado.motivo).toContain("otra copia verificada");
    });

    it("devuelve true con dos copias en medios distintos", () => {
      const copias: Copia[] = [
        { almacenId: "almacen-1", almacenTipo: TipoAlmacen.DISCO_INTERNO, rutaEnAlmacen: "/cerebro", verificada: true },
        { almacenId: "almacen-2", almacenTipo: TipoAlmacen.NUBE, rutaEnAlmacen: "/cerebro", verificada: true },
      ];
      const manifiesto = {
        ...manifiestoBase,
        rutaOrigen: "https://nube.com/cerebro",
        idVolumen: "vol-replica",
        copias,
      };
      const resultado = puedeBorrar(manifiesto, almacenesPorId);
      expect(resultado.puedeBorrar).toBe(true);
    });

    it("devuelve false cuando las copias están en el mismo medio", () => {
      const copias: Copia[] = [
        { almacenId: "almacen-1", almacenTipo: TipoAlmacen.NUBE, rutaEnAlmacen: "/cerebro", verificada: true },
        { almacenId: "almacen-1", almacenTipo: TipoAlmacen.NUBE, rutaEnAlmacen: "/cerebro", verificada: true },
      ];
      const manifiesto = {
        ...manifiestoBase,
        rutaOrigen: "https://nube.com/cerebro",
        idVolumen: "vol-replica",
        copias,
      };
      const resultado = puedeBorrar(manifiesto, almacenesPorId);
      expect(resultado.puedeBorrar).toBe(false);
      expect(resultado.motivo).toContain("mismo medio");
    });

    it("devuelve false cuando no hay copias", () => {
      const manifiesto = {
        ...manifiestoBase,
        rutaOrigen: "https://nube.com/cerebro",
        copias: [],
      };
      const resultado = puedeBorrar(manifiesto, almacenesPorId);
      expect(resultado.puedeBorrar).toBe(false);
    });
  });
});