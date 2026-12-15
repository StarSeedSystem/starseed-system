/**
 * Tests para la sincronización de edificios (Fase E5).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import { describe, it, expect } from "vitest";
import {
  fusionarEdificios,
} from "../sincronia";
import { crearEdificio, agregarPiso } from "../modelo";
import type { Edificio, Piso, PiezaEjecutable } from "../tipos";

describe("sincronia - fusionarEdificios", () => {
  it("lanza error si los edificios tienen IDs distintos", () => {
    const local = crearEdificio({ nombre: "Local", dueno: "maggasukha", ambito: "metagenesis" });
    const remoto = crearEdificio({ nombre: "Remoto", dueno: "maggasukha", ambito: "metagenesis" });
    remoto.id = "otro-id";

    expect(() => fusionarEdificios(local, remoto)).toThrow("No son el mismo edificio.");
  });

  it("fusiona dos edificios sin pisos: resultado idéntico al local", () => {
    const ahora = Date.now();
    const local: Edificio = {
      id: "edf-test",
      nombre: "Edificio Vacio",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [],
      vinculos: [],
      creadoEn: ahora - 10000,
      actualizadoEn: ahora,
    };
    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Edificio Vacio",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [],
      vinculos: [],
      creadoEn: ahora - 10000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.id).toBe("edf-test");
    expect(resultado.edificio.nombre).toBe("Edificio Vacio");
    expect(resultado.edificio.pisos).toHaveLength(0);
    expect(resultado.conflictos).toHaveLength(0);
  });

  it("fusiona dos edificios consigo mismos: mismo resultado y 0 conflictos", () => {
    const local = crearEdificio({ nombre: "Auto", dueno: "maggasukha", ambito: "metagenesis" });
    const resultado = fusionarEdificios(local, local);

    expect(resultado.edificio.id).toBe(local.id);
    expect(resultado.conflictos).toHaveLength(0);
  });

  it("fusiona pisos por ID: si un piso está en ambos, el más reciente gana", () => {
    let local = crearEdificio({ nombre: "Local", dueno: "maggasukha", ambito: "metagenesis" });
    local = agregarPiso(local, { nombre: "Piso A", funcion: "operaciones" });
    local.pisos[0].actualizadoEn = 1000;

    const ahora = Date.now();
    const remoto: Edificio = {
      id: local.id,
      nombre: "Remoto",
      descripcion: local.descripcion,
      dueno: local.dueno,
      ambito: local.ambito,
      pisos: [
        {
          ...local.pisos[0],
          nombre: "Piso A Editado",
          actualizadoEn: 2000,
        },
      ],
      vinculos: [],
      creadoEn: ahora - 10000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.pisos).toHaveLength(1);
    expect(resultado.edificio.pisos[0].nombre).toBe("Piso A Editado");
    expect(resultado.edificio.pisos[0].actualizadoEn).toBe(ahora);
  });

  it("empate de fechas: elige local", () => {
    const ahora = Date.now();
    const fechaIgual = 1000;

    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-1",
          edificioId: "edf-test",
          nombre: "Piso Local",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: fechaIgual,
          actualizadoEn: fechaIgual,
        },
      ],
      vinculos: [],
      creadoEn: fechaIgual,
      actualizadoEn: fechaIgual,
    };

    const remoto: Edificio = {
      ...local,
      pisos: [
        {
          ...local.pisos[0],
          nombre: "Piso Remoto",
        },
      ],
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.pisos).toHaveLength(1);
    expect(resultado.edificio.pisos[0].nombre).toBe("Piso Local");
  });

  it("se conserva un piso solo presente en el local", () => {
    const ahora = Date.now();
    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-local",
          edificioId: "edf-test",
          nombre: "Piso Solo Local",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.pisos).toHaveLength(1);
    expect(resultado.edificio.pisos[0].id).toBe("piso-local");
  });

  it("se conserva un piso solo presente en el remoto", () => {
    const ahora = Date.now();
    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-remoto",
          edificioId: "edf-test",
          nombre: "Piso Solo Remoto",
          funcion: "comunidad",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.pisos).toHaveLength(1);
    expect(resultado.edificio.pisos[0].id).toBe("piso-remoto");
  });

  it("descarta piezas cuyo piso no existe tras fusionar", () => {
    const ahora = Date.now();

    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-local",
          edificioId: "edf-test",
          nombre: "Piso Local",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [
            {
              id: "pieza-1",
              pisoId: "piso-local",
              nombre: "Pieza En Piso",
              tipo: "bot",
              comando: "run",
              permiso: "privado",
              creadoEn: 1000,
            },
          ],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-remoto",
          edificioId: "edf-test",
          nombre: "Piso Remoto",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [
            {
              id: "pieza-2",
              pisoId: "piso-inexistente",
              nombre: "Pieza En Piso Fantasma",
              tipo: "bot",
              comando: "run",
              permiso: "privado",
              creadoEn: 1000,
            },
          ],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.pisos).toHaveLength(2);
    const pisoLocal = resultado.edificio.pisos.find((p) => p.id === "piso-local");
    const pisoRemoto = resultado.edificio.pisos.find((p) => p.id === "piso-remoto");
    expect(pisoLocal?.piezas).toHaveLength(1);
    expect(pisoRemoto?.piezas).toHaveLength(0);
  });

  it("registra conflicto cuando piso está en ambos con contenido diferente", () => {
    const ahora = Date.now();

    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-1",
          edificioId: "edf-test",
          nombre: "Piso Local",
          funcion: "operaciones",
          descripcion: "Descripción Local",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: ["nodo1"], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 2000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-1",
          edificioId: "edf-test",
          nombre: "Piso Remoto",
          funcion: "operaciones",
          descripcion: "Descripción Remota",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: ["nodo2"], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 3000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.conflictos).toHaveLength(1);
    expect(resultado.conflictos[0].id).toBe("piso-1");
    expect(resultado.conflictos[0].tipo).toBe("piso");
    expect(resultado.conflictos[0].eligio).toBe("remoto");
  });

  it("no registra conflicto cuando piso está en ambos con contenido idéntico", () => {
    const ahora = Date.now();
    const pisoCompartido = {
      id: "piso-1",
      edificioId: "edf-test",
      nombre: "Piso Compartido",
      funcion: "operaciones" as const,
      descripcion: "Misma descripción",
      carpetas: [],
      archivos: [],
      piezas: [],
      permisos: { ver: "privado" as const, editar: "privado" as const, ejecutar: "privado" as const },
      asignacion: { nodosIds: ["nodo1"], neuronasIds: [], capaTransmision: "organos" as const },
      vista: "3d" as const,
      creadoEn: 1000,
      actualizadoEn: 2000,
    };

    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [{ ...pisoCompartido }],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [{ ...pisoCompartido, actualizadoEn: 3000 }],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.conflictos.filter((c) => c.tipo === "piso")).toHaveLength(0);
  });

  it("mantiene orden determinista por ID de piso", () => {
    const ahora = Date.now();

    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-c",
          edificioId: "edf-test",
          nombre: "C",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
        {
          id: "piso-a",
          edificioId: "edf-test",
          nombre: "A",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
        {
          id: "piso-b",
          edificioId: "edf-test",
          nombre: "B",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripción: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.pisos[0].id).toBe("piso-a");
    expect(resultado.edificio.pisos[1].id).toBe("piso-b");
    expect(resultado.edificio.pisos[2].id).toBe("piso-c");
  });

  it("resulta válido tras fusión según validarEdificio", () => {
    let local = crearEdificio({ nombre: "Test", dueno: "maggasukha", ambito: "metagenesis" });
    local = agregarPiso(local, { nombre: "Piso 1", funcion: "operaciones" });

    const ahora = Date.now();
    const remoto: Edificio = {
      id: local.id,
      nombre: "Remoto",
      descripcion: local.descripcion,
      dueno: local.dueno,
      ambito: local.ambito,
      pisos: [
        {
          id: "piso-2",
          edificioId: local.id,
          nombre: "Piso 2",
          funcion: "comunidad",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: ["nodo1"], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: ahora - 10000,
          actualizadoEn: ahora - 5000,
        },
      ],
      vinculos: [
        {
          id: "vinc-1",
          tipo: "sincroniza",
          origen: { tipo: "piso", id: "piso-1" },
          destino: { tipo: "piso", id: "piso-2" },
          creadoEn: ahora - 3000,
        },
      ],
      creadoEn: ahora - 10000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.id).toBe(local.id);
    expect(resultado.edificio.pisos).toHaveLength(2);
  });

  it("no muta los argumentos de entrada", () => {
    const ahora = Date.now();

    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-1",
          edificioId: "edf-test",
          nombre: "Piso Local",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-1",
          edificioId: "edf-test",
          nombre: "Piso Remoto",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 2000,
        },
      ],
      vinculos: [
        {
          id: "vinc-1",
          tipo: "sincroniza",
          origen: { tipo: "piso", id: "piso-1" },
          destino: { tipo: "piso", id: "piso-1" },
          creadoEn: ahora,
        },
      ],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const localOriginal = JSON.stringify(local);
    const remotoOriginal = JSON.stringify(remoto);

    fusionarEdificios(local, remoto);

    expect(JSON.stringify(local)).toBe(localOriginal);
    expect(JSON.stringify(remoto)).toBe(remotoOriginal);
  });

  it("fusiona vinculos válidos y descarta huérfanos", () => {
    const ahora = Date.now();

    const local: Edificio = {
      id: "edf-test",
      nombre: "Local",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-1",
          edificioId: "edf-test",
          nombre: "Piso 1",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [
        {
          id: "vinc-ok",
          tipo: "sincroniza",
          origen: { tipo: "piso", id: "piso-1" },
          destino: { tipo: "piso", id: "piso-1" },
          creadoEn: ahora,
        },
      ],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const remoto: Edificio = {
      id: "edf-test",
      nombre: "Remoto",
      descripcion: "",
      dueno: "maggasukha",
      ambito: "metagenesis",
      pisos: [
        {
          id: "piso-2",
          edificioId: "edf-test",
          nombre: "Piso 2",
          funcion: "operaciones",
          descripcion: "",
          carpetas: [],
          archivos: [],
          piezas: [],
          permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
          asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
          vista: "3d",
          creadoEn: 1000,
          actualizadoEn: 1000,
        },
      ],
      vinculos: [
        {
          id: "vinc-orphan",
          tipo: "sincroniza",
          origen: { tipo: "piso", id: "piso-3" },
          destino: { tipo: "piso", id: "piso-4" },
          creadoEn: ahora,
        },
      ],
      creadoEn: 1000,
      actualizadoEn: ahora,
    };

    const resultado = fusionarEdificios(local, remoto);

    expect(resultado.edificio.pisos).toHaveLength(2);
    expect(resultado.edificio.vinculos).toHaveLength(1);
    expect(resultado.edificio.vinculos[0].id).toBe("vinc-ok");
  });
});