/**
 * Tests para el modelo, permisos y guardado de Edificios (EDI1205A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import { describe, it, expect } from "vitest";
import {
  crearEdificio,
  renombrarEdificio,
  agregarPiso,
  quitarPiso,
  renombrarPiso,
  actualizarPiso,
  agregarVinculo,
  quitarVinculo,
  validarEdificio,
  vecinosDePiso,
  pisosPorFuncion,
  pisosDeNodo,
} from "../modelo";
import {
  puedeVerPiso,
  puedeEditarPiso,
  puedeEjecutarPiso,
  nivelPermisoPermitido,
  validarPermisosPieza,
  sanitizarPermisoPieza,
} from "../permisos";
import {
  serializarEdificio,
  deserializarEdificio,
  guardarEdificioEnAlmacen,
  cargarEdificioDeAlmacen,
  migrarEdificioAlmacenado,
} from "../guardado";
import type { AlmacenInyectado } from "../guardado";
import type { PiezaEjecutable, Piso } from "../tipos";

describe("Edificios - Modelo y Consultas del Grafo", () => {
  it("crea un edificio correctamente", () => {
    const edf = crearEdificio({ nombre: "Mi Edificio", dueno: "maggasukha", ambito: "metagenesis" });
    expect(edf.nombre).toBe("Mi Edificio");
    expect(edf.dueno).toBe("maggasukha");
    expect(edf.ambito).toBe("metagenesis");
    expect(edf.pisos).toHaveLength(0);
    expect(edf.vinculos).toHaveLength(0);
  });

  it("renombra un edificio", () => {
    let edf = crearEdificio({ nombre: "Viejo", dueno: "alex", ambito: "libre" });
    edf = renombrarEdificio(edf, "Nuevo Nombre");
    expect(edf.nombre).toBe("Nuevo Nombre");
  });

  it("añade, actualiza y quita pisos", () => {
    let edf = crearEdificio({ nombre: "Test", dueno: "alex", ambito: "genesis" });
    edf = agregarPiso(edf, { nombre: "Dirección", funcion: "operaciones" });
    expect(edf.pisos).toHaveLength(1);
    const pisoId = edf.pisos[0].id;

    edf = actualizarPiso(edf, pisoId, { descripcion: "Sala de mando" });
    expect(edf.pisos[0].descripcion).toBe("Sala de mando");

    edf = renombrarPiso(edf, pisoId, "Mando Central");
    expect(edf.pisos[0].nombre).toBe("Mando Central");

    edf = quitarPiso(edf, pisoId);
    expect(edf.pisos).toHaveLength(0);
  });

  it("gestiona vínculos entre pisos y limpia huérfanos al quitar piso", () => {
    let edf = crearEdificio({ nombre: "Grafo", dueno: "alex", ambito: "poligenesis" });
    edf = agregarPiso(edf, { nombre: "Piso A" });
    edf = agregarPiso(edf, { nombre: "Piso B" });
    const idA = edf.pisos[0].id;
    const idB = edf.pisos[1].id;

    edf = agregarVinculo(edf, {
      tipo: "sincroniza",
      origen: { tipo: "piso", id: idA },
      destino: { tipo: "piso", id: idB },
    });
    expect(edf.vinculos).toHaveLength(1);
    expect(vecinosDePiso(edf, idA)).toHaveLength(1);
    expect(vecinosDePiso(edf, idA)[0].id).toBe(idB);

    // Validar edificio correcto
    expect(validarEdificio(edf)).toHaveLength(0);

    // Quitar piso B debe borrar el vínculo huérfano
    edf = quitarPiso(edf, idB);
    expect(edf.vinculos).toHaveLength(0);
    expect(validarEdificio(edf)).toHaveLength(0);
  });

  it("detecta IDs duplicados en validación", () => {
    let edf = crearEdificio({ nombre: "Duplicado", dueno: "alex", ambito: "libre" });
    edf = agregarPiso(edf, { nombre: "P1" });
    // Forzamos duplicado para test
    edf.pisos.push({ ...edf.pisos[0] });
    const errores = validarEdificio(edf);
    expect(errores.some((e) => e.includes("duplicado"))).toBe(true);
  });

  it("filtra pisos por función y por nodo", () => {
    let edf = crearEdificio({ nombre: "Filtros", dueno: "alex", ambito: "genesis" });
    edf = agregarPiso(edf, { nombre: "P1", funcion: "desarrollo", asignacion: { nodosIds: ["nodo-mac"], neuronasIds: [], capaTransmision: "organos" } });
    edf = agregarPiso(edf, { nombre: "P2", funcion: "comunidad" });

    expect(pisosPorFuncion(edf, "desarrollo")).toHaveLength(1);
    expect(pisosDeNodo(edf, "nodo-mac")).toHaveLength(1);
    expect(pisosDeNodo(edf, "nodo-otro")).toHaveLength(0);
  });
});

describe("Edificios - Permisos y Regla de Piezas", () => {
  it("respeta permisos de ver, editar y ejecutar", () => {
    const edf = crearEdificio({ nombre: "Permisos", dueno: "maggasukha", ambito: "metagenesis" });
    let edfPiso = agregarPiso(edf, {
      nombre: "Sala Privada",
      permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
    });
    const piso = edfPiso.pisos[0];

    // Dueño siempre puede
    expect(puedeVerPiso(edfPiso, piso, { usuarioId: "maggasukha" })).toBe(true);
    // Otro usuario no puede
    expect(puedeVerPiso(edfPiso, piso, { usuarioId: "invitado" })).toBe(false);

    // Si cambiamos a público
    edfPiso = actualizarPiso(edfPiso, piso.id, { permisos: { ver: "publico", editar: "privado", ejecutar: "privado" } });
    const pisoPublico = edfPiso.pisos[0];
    expect(puedeVerPiso(edfPiso, pisoPublico, { usuarioId: "invitado" })).toBe(true);
    expect(puedeEditarPiso(edfPiso, pisoPublico, { usuarioId: "invitado" })).toBe(false);
  });

  it("cumple la regla: pieza ejecutable nunca hereda más permiso que su piso", () => {
    const pisoPrivado: Piso = {
      id: "p1",
      edificioId: "e1",
      nombre: "Piso Privado",
      funcion: "operaciones",
      descripcion: "",
      carpetas: [],
      archivos: [],
      piezas: [],
      permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
      asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
      vista: "3d",
      creadoEn: 0,
      actualizadoEn: 0,
    };

    const piezaPublica: PiezaEjecutable = {
      id: "pz1",
      pisoId: "p1",
      nombre: "Bot público",
      tipo: "bot",
      comando: "run",
      permiso: "publico",
      creadoEn: 0,
    };

    expect(validarPermisosPieza(pisoPrivado, piezaPublica)).toBe(false);
    const piezaSanitizada = sanitizarPermisoPieza(pisoPrivado, piezaPublica);
    expect(piezaSanitizada.permiso).toBe("privado");
    expect(validarPermisosPieza(pisoPrivado, piezaSanitizada)).toBe(true);
  });
});

describe("Edificios - Guardado, Serialización y Migración", () => {
  it("serializa, deserializa y migra edificios correctamente", () => {
    const edf = crearEdificio({ nombre: "Persistencia", dueno: "alex", ambito: "metagenesis" });
    const jsonStr = serializarEdificio(edf);
    expect(jsonStr).toContain("Persistencia");

    const deserializado = deserializarEdificio(jsonStr);
    expect(deserializado).not.toBeNull();
    expect(deserializado?.nombre).toBe("Persistencia");
    expect(deserializado?.id).toBe(edf.id);
  });

  it("maneja almacén inyectado correctamente", () => {
    const memoria: Record<string, string> = {};
    const almacenInyectado: AlmacenInyectado = {
      leer: (k: string) => memoria[k] ?? null,
      escribir: (k: string, v: string) => {
        memoria[k] = v;
      },
    };

    const edf = crearEdificio({ nombre: "Almacenado", dueno: "alex", ambito: "genesis" });
    guardarEdificioEnAlmacen(almacenInyectado, "edificio_1", edf);

    const cargado = cargarEdificioDeAlmacen(almacenInyectado, "edificio_1");
    expect(cargado).not.toBeNull();
    expect(cargado?.nombre).toBe("Almacenado");
  });

  it("retorna null ante JSON inválido o formato desconocido", () => {
    expect(deserializarEdificio("{ mal formato")).toBeNull();
    expect(migrarEdificioAlmacenado({ version: 999 })).toBeNull();
  });
});
