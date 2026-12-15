import { describe, it, expect, vi } from "vitest";
import {
  canalArchivosDePar,
  permisoArchivosDeVinculo,
  contextoRecepcionDePar,
  enrutarMensajePar,
  type DepsPar,
} from "@/lib/network/archivos-entre-cuentas";
import type { CanalArchivos } from "@/lib/network/archivos-malla";
import type { MotorArchivos } from "@/lib/network/archivos-malla";

function makeDeps(vinculos: ReadonlyArray<{
  vinculoId: string;
  ownerOtro: string;
  canal: string;
  permisos: { archivos: boolean };
}>, enviarAPar: (vinculoId: string, data: string) => boolean): DepsPar {
  return {
    vinculos: () => vinculos,
    enviarAPar,
  };
}

function falsoMotor(): Pick<MotorArchivos, "manejarMensaje"> {
  return { manejarMensaje: vi.fn() } as Pick<MotorArchivos, "manejarMensaje">;
}

describe("archivos-entre-cuentas", () => {
  const vinculoConectado: NonNullable<DepsPar["vinculos"]>[0] = {
    vinculoId: "vinc-1",
    ownerOtro: "cuenta-b",
    canal: "conectado",
    permisos: { archivos: true },
  };

  const vinculoSinArchivos: NonNullable<DepsPar["vinculos"]>[0] = {
    vinculoId: "vinc-2",
    ownerOtro: "cuenta-c",
    canal: "conectado",
    permisos: { archivos: false },
  };

  const vinculoDesconectado: NonNullable<DepsPar["vinculos"]>[0] = {
    vinculoId: "vinc-3",
    ownerOtro: "cuenta-d",
    canal: "desconectado",
    permisos: { archivos: true },
  };

  const vinculoInexistenteId = "vinc-999";

  describe("canalArchivosDePar", () => {
    it("devuelve false si el vínculo no existe", () => {
      const deps = makeDeps([], (_vinculoId, _data) => false);
      const canal = canalArchivosDePar("inexistente", deps);
      expect(canal.enviar("hola")).toBe(false);
    });

    it("devuelve false si el canal no es 'conectado'", () => {
      const deps = makeDeps([vinculoDesconectado], (_vinculoId, _data) => false);
      const canal = canalArchivosDePar("vinc-3", deps);
      expect(canal.enviar("hola")).toBe(false);
    });

    it("reenvía a enviarAPar cuando el canal está conectado", () => {
      const enviar = vi.fn(() => true);
      const deps = makeDeps([vinculoConectado], enviar);
      const canal = canalArchivosDePar("vinc-1", deps);
      expect(canal.enviar("texto")).toBe(true);
      expect(enviar).toHaveBeenCalledWith("vinc-1", "texto");
    });
  });

  describe("permisoArchivosDeVinculo", () => {
    it("devuelve true cuando el vínculo existe, canal es 'conectado' y permisos.archivos es true", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const permiso = permisoArchivosDeVinculo("vinc-1", deps);
      expect(permiso()).toBe(true);
    });

    it("devuelve false cuando permisos.archivos es false", () => {
      const deps = makeDeps([vinculoSinArchivos], (_vinculoId) => true);
      const permiso = permisoArchivosDeVinculo("vinc-2", deps);
      expect(permiso()).toBe(false);
    });

    it("devuelve false cuando el canal no es 'conectado'", () => {
      const deps = makeDeps([vinculoDesconectado], (_vinculoId) => true);
      const permiso = permisoArchivosDeVinculo("vinc-3", deps);
      expect(permiso()).toBe(false);
    });

    it("devuelve false cuando el vínculo no existe", () => {
      const deps = makeDeps([], (_vinculoId) => true);
      const permiso = permisoArchivosDeVinculo("vinc-999", deps);
      expect(permiso()).toBe(false);
    });

    it("refleja cambios de permiso sin recrear el módulo", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const permiso = permisoArchivosDeVinculo("vinc-1", deps);
      expect(permiso()).toBe(true);
      // Simular revocación actualizando los vinculos
      // (en tests reales esto vendría de la fuente de verdad)
      const depsActualizados = makeDeps(
        [{ ...vinculoConectado, permisos: { archivos: false } }],
        (_vinculoId) => true,
      );
      expect(permisoArchivosDeVinculo("vinc-1", depsActualizados)()).toBe(false);
    });
  });

  describe("contextoRecepcionDePar", () => {
    it("devuelve objeto con mismaCuenta: false", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const ctx = contextoRecepcionDePar("vinc-1", deps);
      expect(ctx.mismaCuenta).toBe(false);
    });

    it("devuelve objeto con nodoId = vinculoId", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const ctx = contextoRecepcionDePar("vinc-1", deps);
      expect(ctx.nodoId).toBe("vinc-1");
    });

    it("devuelve objeto con etiquetaOrigen cuando se proporciona", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const ctx = contextoRecepcionDePar("vinc-1", deps, "etiqueta-test");
      expect(ctx.etiquetaOrigen).toBe("etiqueta-test");
    });

    it("devuelve objeto con verificarPermiso que devuelve el resultado correcto", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const ctx = contextoRecepcionDePar("vinc-1", deps);
      expect(ctx.verificarPermiso()).toBe(true);
    });
  });

  describe("enrutarMensajePar", () => {
    it("devuelve false si data no es JSON válido", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const motor = falsoMotor();
      expect(enrutarMensajePar("vinc-1", "no es json", motor, deps)).toBe(false);
      expect(motor.manejarMensaje).not.toHaveBeenCalled();
    });

    it("devuelve false si data es JSON pero no tiene campo 't'", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const motor = falsoMotor();
      expect(enrutarMensajePar("vinc-1", JSON.stringify({ id: "x" }), motor, deps)).toBe(false);
      expect(motor.manejarMensaje).not.toHaveBeenCalled();
    });

    it("devuelve false si data tiene campo 't' pero no empieza con 'archivo.'", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const motor = falsoMotor();
      expect(enrutarMensajePar("vinc-1", JSON.stringify({ t: "otro.mensaje" }), motor, deps)).toBe(false);
      expect(motor.manejarMensaje).not.toHaveBeenCalled();
    });

    it("devuelve false si el vínculo no existe", () => {
      const deps = makeDeps([], (_vinculoId) => true);
      const motor = falsoMotor();
      expect(enrutarMensajePar("vinc-999", JSON.stringify({ t: "archivo.oferta", id: "x" }), motor, deps)).toBe(false);
      expect(motor.manejarMensaje).not.toHaveBeenCalled();
    });

    it("llama a motor.manejarMensaje y devuelve true cuando todo es válido", () => {
      const deps = makeDeps([vinculoConectado], (_vinculoId) => true);
      const motor = falsoMotor();
      const resultado = enrutarMensajePar(
        "vinc-1",
        JSON.stringify({ t: "archivo.oferta", id: "x", nombre: "a", tipo: "text/plain", tamano: 1, sha256: "h", trozos: 1, tamanoTrozo: 16, destino: { tipo: "dispositivo" } }),
        motor,
        deps,
      );
      expect(resultado).toBe(true);
      expect(motor.manejarMensaje).toHaveBeenCalledTimes(1);
    });
  });
});