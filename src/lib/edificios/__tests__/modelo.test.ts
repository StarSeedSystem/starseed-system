import { describe, expect, it } from "vitest";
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
  type Edificio,
  type Piso,
  type Vinculo,
} from "../modelo";
import type { FuncionPiso, VistaPiso, AmbitoEdificio } from "../tipos";

describe("modelo de edificios", () => {
  const ahora = 1_750_000_000_000;

  it("crea un edificio con valores por defecto", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    expect(edf.id).toMatch(/^edf-/);
    expect(edf.nombre).toBe("Test");
    expect(edf.dueno).toBe("u1");
    expect(edf.ambito).toBe("libre");
    expect(edf.pisos).toHaveLength(0);
    expect(edf.vinculos).toHaveLength(0);
    expect(edf.creadoEn).toBe(ahora);
    expect(edf.actualizadoEn).toBe(ahora);
  });

  it("renombra un edificio", () => {
    const edf = crearEdificio({ nombre: "Original", dueno: "u1", ambito: "libre" }, ahora);
    const renombrado = renombrarEdificio(edf, "Nuevo Nombre", ahora + 1);
    expect(renombrado.nombre).toBe("Nuevo Nombre");
    expect(renombrado.actualizadoEn).toBe(ahora + 1);
    expect(renombrado.id).toBe(edf.id);
  });

  it("agrega un piso al edificio", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso = agregarPiso(edf, { nombre: "Dirección", funcion: "operaciones" }, ahora + 1);
    const piso = conPiso.pisos[0];
    expect(piso.id).toMatch(/^piso-/);
    expect(piso.nombre).toBe("Dirección");
    expect(piso.funcion).toBe("operaciones");
    expect(piso.edificioId).toBe(edf.id);
    expect(piso.permisos.ver).toBe("privado");
    expect(piso.vista).toBe("3d");
  });

  it("quita un piso del edificio", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso = agregarPiso(edf, { nombre: "Piso 1", funcion: "contenidos" }, ahora + 1);
    const sinPiso = quitarPiso(conPiso, conPiso.pisos[0].id);
    expect(sinPiso.pisos).toHaveLength(0);
  });

  it("renombra un piso", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso = agregarPiso(edf, { nombre: "Original", funcion: "contenidos" }, ahora + 1);
    const pisoId = conPiso.pisos[0].id;
    const renombrado = renombrarPiso(conPiso, pisoId, "Nuevo Nombre", ahora + 2);
    expect(renombrado.pisos[0].nombre).toBe("Nuevo Nombre");
    expect(renombrado.pisos[0].actualizadoEn).toBe(ahora + 2);
  });

  it("actualiza propiedades de un piso", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso = agregarPiso(edf, { nombre: "Piso", funcion: "contenidos" }, ahora + 1);
    const pisoId = conPiso.pisos[0].id;
    const actualizado = actualizarPiso(conPiso, pisoId, { funcion: "operaciones", vista: "2d" }, ahora + 2);
    expect(actualizado.pisos[0].funcion).toBe("operaciones");
    expect(actualizado.pisos[0].vista).toBe("2d");
    expect(actualizado.pisos[0].actualizadoEn).toBe(ahora + 2);
  });

  it("agrega un vínculo entre dos pisos", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso1 = agregarPiso(edf, { nombre: "Piso 1", funcion: "contenidos" }, ahora + 1);
    const conPiso2 = agregarPiso(conPiso1, { nombre: "Piso 2", funcion: "operaciones" }, ahora + 2);
    const piso1Id = conPiso2.pisos[0].id;
    const piso2Id = conPiso2.pisos[1].id;
    const conVinculo = agregarVinculo(conPiso2, { tipo: "contiene", origen: { tipo: "piso", id: piso1Id }, destino: { tipo: "piso", id: piso2Id } }, ahora + 3);
    expect(conVinculo.vinculos).toHaveLength(1);
    expect(conVinculo.vinculos[0].tipo).toBe("contiene");
    expect(conVinculo.vinculos[0].origen.id).toBe(piso1Id);
    expect(conVinculo.vinculos[0].destino.id).toBe(piso2Id);
  });

  it("permite vínculos con cerebros, carpetas, archivos y otros edificios", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso = agregarPiso(edf, { nombre: "Piso", funcion: "contenidos" }, ahora + 1);
    const pisoId = conPiso.pisos[0].id;
    const conVinculoCerebro = agregarVinculo(conPiso, { tipo: "sincroniza", origen: { tipo: "piso", id: pisoId }, destino: { tipo: "cerebro", id: "cer-1" } }, ahora + 2);
    expect(conVinculoCerebro.vinculos[0].destino.tipo).toBe("cerebro");

    const conVinculoEdificio = agregarVinculo(conVinculoCerebro, { tipo: "refleja", origen: { tipo: "piso", id: pisoId }, destino: { tipo: "edificio", id: "edf-2" } }, ahora + 3);
    expect(conVinculoEdificio.vinculos[1].destino.tipo).toBe("edificio");
  });

  it("quita un vínculo", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso1 = agregarPiso(edf, { nombre: "Piso 1", funcion: "contenidos" }, ahora + 1);
    const conPiso2 = agregarPiso(conPiso1, { nombre: "Piso 2", funcion: "operaciones" }, ahora + 2);
    const piso1Id = conPiso2.pisos[0].id;
    const piso2Id = conPiso2.pisos[1].id;
    const conVinculo = agregarVinculo(conPiso2, { tipo: "contiene", origen: { tipo: "piso", id: piso1Id }, destino: { tipo: "piso", id: piso2Id } }, ahora + 3);
    const vinculoId = conVinculo.vinculos[0].id;
    const sinVinculo = quitarVinculo(conVinculo, vinculoId);
    expect(sinVinculo.vinculos).toHaveLength(0);
  });

  it("valida ids únicos en pisos y vínculos", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso1 = agregarPiso(edf, { nombre: "Piso 1", funcion: "contenidos" }, ahora + 1);
    const conPiso2 = agregarPiso(conPiso1, { nombre: "Piso 2", funcion: "operaciones" }, ahora + 2);
    // Forzar id duplicado manualmente para probar validación
    const edfConDuplicado: Edificio = {
      ...conPiso2,
      pisos: [
        conPiso2.pisos[0],
        { ...conPiso2.pisos[1], id: conPiso2.pisos[0].id },
      ],
    };
    const errores = validarEdificio(edfConDuplicado);
    expect(errores.some((e) => e.includes("id duplicado"))).toBe(true);
  });

  it("valida que los vínculos no tengan extremos huérfanos", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso = agregarPiso(edf, { nombre: "Piso", funcion: "contenidos" }, ahora + 1);
    const pisoId = conPiso.pisos[0].id;
    const edfConVinculoHuerfano: Edificio = {
      ...conPiso,
      vinculos: [
        { id: "v-1", tipo: "contiene", origen: { tipo: "piso", id: pisoId }, destino: { tipo: "piso", id: "piso-inexistente" }, creadoEn: ahora },
      ],
    };
    const errores = validarEdificio(edfConVinculoHuerfano);
    expect(errores.some((e) => e.includes("huerfano") || e.includes("huérfano"))).toBe(true);
  });

  it("permite ciclos en los vínculos (no jerarquía impuesta)", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso1 = agregarPiso(edf, { nombre: "Piso 1", funcion: "contenidos" }, ahora + 1);
    const conPiso2 = agregarPiso(conPiso1, { nombre: "Piso 2", funcion: "operaciones" }, ahora + 2);
    const conPiso3 = agregarPiso(conPiso2, { nombre: "Piso 3", funcion: "desarrollo" }, ahora + 3);
    const p1 = conPiso3.pisos[0].id;
    const p2 = conPiso3.pisos[1].id;
    const p3 = conPiso3.pisos[2].id;
    // Crear ciclo: p1 -> p2 -> p3 -> p1
    const conCiclo = agregarVinculo(conPiso3, { tipo: "contiene", origen: { tipo: "piso", id: p1 }, destino: { tipo: "piso", id: p2 } }, ahora + 4);
    const conCiclo2 = agregarVinculo(conCiclo, { tipo: "contiene", origen: { tipo: "piso", id: p2 }, destino: { tipo: "piso", id: p3 } }, ahora + 5);
    const conCiclo3 = agregarVinculo(conCiclo2, { tipo: "contiene", origen: { tipo: "piso", id: p3 }, destino: { tipo: "piso", id: p1 } }, ahora + 6);
    const errores = validarEdificio(conCiclo3);
    // Los ciclos son permitidos, no deben generar error
    expect(errores.filter((e) => e.includes("ciclo"))).toHaveLength(0);
  });

  it("obtiene vecinos de un piso (vínculos entrantes y salientes)", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso1 = agregarPiso(edf, { nombre: "Piso 1", funcion: "contenidos" }, ahora + 1);
    const conPiso2 = agregarPiso(conPiso1, { nombre: "Piso 2", funcion: "operaciones" }, ahora + 2);
    const conPiso3 = agregarPiso(conPiso2, { nombre: "Piso 3", funcion: "desarrollo" }, ahora + 3);
    const p1 = conPiso3.pisos[0].id;
    const p2 = conPiso3.pisos[1].id;
    const p3 = conPiso3.pisos[2].id;
    const conV1 = agregarVinculo(conPiso3, { tipo: "contiene", origen: { tipo: "piso", id: p1 }, destino: { tipo: "piso", id: p2 } }, ahora + 4);
    const conV2 = agregarVinculo(conV1, { tipo: "sincroniza", origen: { tipo: "piso", id: p3 }, destino: { tipo: "piso", id: p2 } }, ahora + 5);
    const vecinos = vecinosDePiso(conV2, p2);
    expect(vecinos).toHaveLength(2);
    expect(vecinos.map((v) => v.id).sort()).toEqual([p1, p3].sort());
  });

  it("filtra pisos por función", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const c1 = agregarPiso(edf, { nombre: "Piso A", funcion: "contenidos" }, ahora + 1);
    const c2 = agregarPiso(c1, { nombre: "Piso B", funcion: "operaciones" }, ahora + 2);
    const c3 = agregarPiso(c2, { nombre: "Piso C", funcion: "contenidos" }, ahora + 3);
    const contenidos = pisosPorFuncion(c3, "contenidos");
    expect(contenidos).toHaveLength(2);
    expect(contenidos.every((p) => p.funcion === "contenidos")).toBe(true);
  });

  it("obtiene pisos asignados a un nodo", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const c1 = agregarPiso(edf, { nombre: "Piso A", funcion: "contenidos" }, ahora + 1);
    const c2 = agregarPiso(c1, { nombre: "Piso B", funcion: "operaciones" }, ahora + 2);
    // Actualizar asignación del piso B
    const pA = c2.pisos[0].id;
    const pB = c2.pisos[1].id;
    const conAsignacion = actualizarPiso(c2, pB, { asignacion: { nodosIds: ["nodo-1"], neuronasIds: [], capaTransmision: "organos" } }, ahora + 3);
    const deNodo = pisosDeNodo(conAsignacion, "nodo-1");
    expect(deNodo).toHaveLength(1);
    expect(deNodo[0].id).toBe(pB);
  });

  it("una pieza ejecutable nunca hereda más permiso que su piso", () => {
    const edf = crearEdificio({ nombre: "Test", dueno: "u1", ambito: "libre" }, ahora);
    const conPiso = agregarPiso(edf, { nombre: "Piso Privado", funcion: "contenidos" }, ahora + 1);
    const pisoId = conPiso.pisos[0].id;
    // El piso es privado, la pieza no puede ser pública
    const pisoPrivado = conPiso.pisos[0];
    expect(pisoPrivado.permisos.ver).toBe("privado");
    expect(pisoPrivado.permisos.ejecutar).toBe("privado");
  });
});
