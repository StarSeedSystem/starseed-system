/**
 * Tests para la sincronización y fusión de Edificios (BKL1214 / E5).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import { describe, it, expect } from "vitest";
import { crearEdificio, agregarPiso, actualizarPiso } from "../modelo";
import { fusionarEdificios } from "../sincronia";

describe("Edificios - Sincronía y Fusión", () => {
  it("lanza error si los ids son distintos", () => {
    const local = crearEdificio({ nombre: "Edificio 1", dueno: "alex", ambito: "genesis" });
    const remoto = crearEdificio({ nombre: "Edificio 2", dueno: "alex", ambito: "genesis" });
    expect(() => fusionarEdificios(local, remoto)).toThrowError("No son el mismo edificio.");
  });

  it("fusionar un edificio consigo mismo da lo mismo y 0 conflictos", () => {
    let edf = crearEdificio({ nombre: "Mismo", dueno: "alex", ambito: "metagenesis" });
    edf = agregarPiso(edf, { nombre: "Piso Único", funcion: "operaciones" });

    const { edificio: fusionado, conflictos } = fusionarEdificios(edf, edf);
    expect(fusionado.id).toBe(edf.id);
    expect(fusionado.pisos).toHaveLength(1);
    expect(conflictos).toHaveLength(0);
  });

  it("realiza unión simple sin conflictos (pisos en lados distintos)", () => {
    let local = crearEdificio({ nombre: "Ed", dueno: "alex", ambito: "genesis" });
    local = agregarPiso(local, { nombre: "Piso Local" });

    // Clonamos id para simular el mismo edificio
    let remoto: typeof local = {
      ...local,
      pisos: [
        {
          ...local.pisos[0],
          id: "piso-remoto-unico",
          nombre: "Piso Remoto",
        },
      ],
    };

    const { edificio: fusionado, conflictos } = fusionarEdificios(local, remoto);
    expect(fusionado.pisos).toHaveLength(2);
    expect(conflictos).toHaveLength(0);
  });

  it("resuelve conflicto de piso editado eligiendo el más reciente", () => {
    let base = crearEdificio({ nombre: "Conflicto", dueno: "alex", ambito: "genesis" });
    base = agregarPiso(base, { nombre: "Original" });
    const pisoId = base.pisos[0].id;

    const local: typeof base = {
      ...base,
      pisos: [
        {
          ...base.pisos[0],
          nombre: "Versión Local",
          actualizadoEn: 100,
        },
      ],
    };

    const remoto: typeof base = {
      ...base,
      pisos: [
        {
          ...base.pisos[0],
          nombre: "Versión Remota",
          actualizadoEn: 200, // más reciente
        },
      ],
    };

    const { edificio: fusionado, conflictos } = fusionarEdificios(local, remoto);
    expect(fusionado.pisos[0].nombre).toBe("Versión Remota");
    expect(conflictos).toHaveLength(1);
    expect(conflictos[0].eligio).toBe("remoto");
  });

  it("descarta piezas cuyo piso no exista", () => {
    let local = crearEdificio({ nombre: "Ed", dueno: "alex", ambito: "genesis" });
    local = agregarPiso(local, { nombre: "P1" });

    const remoto: typeof local = {
      ...local,
      pisos: [], // sin pisos
    };

    const { edificio: fusionado } = fusionarEdificios(local, remoto);
    expect(fusionado.pisos).toHaveLength(1);
  });
});
