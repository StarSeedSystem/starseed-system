import { describe, it, expect } from "vitest";
import {
  huellaDeCopia,
  copiaVerificada,
  planAlivio,
  type HuellaCopia,
  type ResultadoVerificacion,
  type PlanAlivio,
} from "../almacen-verificacion";

const SHA_A = "a".repeat(64);
const SHA_B = "b".repeat(64);
const SHA_C = "c".repeat(64);

describe("almacen-verificacion.ts", () => {
  describe("huellaDeCopia", () => {
    it("calcula la huella con entradas, bytes y lista de SHA-256", () => {
      const entrada = {
        entradas: 3,
        bytes: 1024,
        shas: [SHA_A, SHA_B, SHA_C],
      };
      const huella = huellaDeCopia(entrada);
      expect(huella.entradas).toBe(3);
      expect(huella.bytes).toBe(1024);
      expect(huella.shas).toEqual([SHA_A, SHA_B, SHA_C]);
      expect(huella.raiz).toBeDefined();
      expect(typeof huella.raiz).toBe("string");
      expect(huella.raiz.length).toBe(64);
    });

    it("ordena las shas antes de calcular la raíz", () => {
      const desordenado = { entradas: 2, bytes: 512, shas: [SHA_B, SHA_A] };
      const ordenado = { entradas: 2, bytes: 512, shas: [SHA_A, SHA_B] };
      expect(huellaDeCopia(desordenado).raiz).toBe(huellaDeCopia(ordenado).raiz);
    });

    it("devuelve raíz vacía para lista vacía", () => {
      const huella = huellaDeCopia({ entradas: 0, bytes: 0, shas: [] });
      expect(huella.raiz).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    });

    it("lanza si hay SHA inválido (no 64 hex)", () => {
      expect(() => huellaDeCopia({ entradas: 1, bytes: 10, shas: ["abc"] })).toThrow();
    });
  });

  describe("copiaVerificada", () => {
    it("devuelve éxito cuando la lectura coincide con la raíz", () => {
      const original = { entradas: 2, bytes: 512, shas: [SHA_A, SHA_B] };
      const huella = huellaDeCopia(original);
      const resultado = copiaVerificada(huella, huella.shas);
      expect(resultado.ok).toBe(true);
      expect(resultado.raiz).toBe(huella.raiz);
    });

    it("devuelve error cuando la lectura tiene distinta raíz", () => {
      const original = { entradas: 2, bytes: 512, shas: [SHA_A, SHA_B] };
      const huella = huellaDeCopia(original);
      const lecturaDistinta = [SHA_A, SHA_C];
      const resultado = copiaVerificada(huella, lecturaDistinta);
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("raiz-distinta");
    });

    it("devuelve error cuando la lectura tiene distinta cantidad de entradas", () => {
      const original = { entradas: 2, bytes: 512, shas: [SHA_A, SHA_B] };
      const huella = huellaDeCopia(original);
      const lecturaCorta = [SHA_A];
      const resultado = copiaVerificada(huella, lecturaCorta);
      expect(resultado.ok).toBe(false);
      expect(resultado.motivo).toBe("entradas-distintas");
    });
  });

  describe("planAlivio", () => {
    const listaBlanca = ["/datos", "/backups", "/export"];

    it("acepta ruta en lista blanca", () => {
      const plan = planAlivio("/datos/archivo.txt", listaBlanca);
      expect(plan.permitido).toBe(true);
      expect(plan.ruta).toBe("/datos/archivo.txt");
    });

    it("rechaza ruta fuera de lista blanca", () => {
      const plan = planAlivio("/otro/archivo.txt", listaBlanca);
      expect(plan.permitido).toBe(false);
      expect(plan.motivo).toBe("ruta-prohibida");
    });

    it("rechaza secretos (.env, .key, .pem)", () => {
      expect(planAlivio("/datos/secreto.env", listaBlanca).permitido).toBe(false);
      expect(planAlivio("/datos/clave.key", listaBlanca).permitido).toBe(false);
      expect(planAlivio("/datos/cert.pem", listaBlanca).permitido).toBe(false);
      expect(planAlivio("/datos/.env.production", listaBlanca).permitido).toBe(false);
    });

    it("rechaza .git", () => {
      expect(planAlivio("/datos/.git/config", listaBlanca).permitido).toBe(false);
      expect(planAlivio("/backups/.git/objects/abc", listaBlanca).permitido).toBe(false);
    });

    it("rechaza memoria (carpetas de memoria)", () => {
      expect(planAlivio("/datos/memoria/archivo", listaBlanca).permitido).toBe(false);
      expect(planAlivio("/backups/memory/dump", listaBlanca).permitido).toBe(false);
      expect(planAlivio("/export/.starseed/memoria", listaBlanca).permitido).toBe(false);
    });

    it("rechaza worktrees con cola activa", () => {
      expect(planAlivio("/datos/worktrees/cola-activa/archivo", listaBlanca).permitido).toBe(false);
      expect(planAlivio("/backups/.git/worktrees/wt1", listaBlanca).permitido).toBe(false);
    });

    it("normaliza rutas con .. y symlinks relativos", () => {
      const plan = planAlivio("/datos/../datos/archivo.txt", listaBlanca);
      expect(plan.permitido).toBe(true);
    });
  });
});