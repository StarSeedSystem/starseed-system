/**
 * Tests del módulo puro de permisos de Edificios (EDI1205A, parte 3).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */
import { describe, it, expect } from "vitest";
import {
  puedeVerPiso,
  puedeEditarPiso,
  puedeEjecutarPiso,
  nivelPermisoPermitido,
  validarPermisosPieza,
  sanitizarPermisoPieza,
  type ContextoPermisos,
} from "../permisos";
import type {
  Edificio,
  Piso,
  PiezaEjecutable,
  NivelPermiso,
} from "../tipos";

const AHORA = 1_750_000_000_000;

function edificioConDueno(dueno = "maggasukha"): Edificio {
  return {
    id: "edificio-1",
    nombre: "Edificio de prueba",
    descripcion: "",
    dueno,
    ambito: "libre",
    pisos: [],
    vinculos: [],
    creadoEn: AHORA,
    actualizadoEn: AHORA,
  };
}

function pisoConPermisos(
  permisos: Piso["permisos"],
  extras: Partial<Piso> = {},
): Piso {
  return {
    id: "piso-1",
    edificioId: "edificio-1",
    nombre: "Piso de prueba",
    funcion: "operaciones",
    descripcion: "",
    carpetas: [],
    archivos: [],
    piezas: [],
    permisos,
    asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
    vista: "3d",
    creadoEn: AHORA,
    actualizadoEn: AHORA,
    ...extras,
  };
}

describe("permisos de piso: ver, editar y ejecutar", () => {
  it("por defecto privado: solo el dueño puede ver, editar y ejecutar", () => {
    const edificio = edificioConDueno();
    const piso = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "privado" });
    const dueno: ContextoPermisos = { usuarioId: "maggasukha" };
    const invitado: ContextoPermisos = { usuarioId: "persona-invitada" };
    expect(puedeVerPiso(edificio, piso, dueno)).toBe(true);
    expect(puedeEditarPiso(edificio, piso, dueno)).toBe(true);
    expect(puedeEjecutarPiso(edificio, piso, dueno)).toBe(true);
    expect(puedeVerPiso(edificio, piso, invitado)).toBe(false);
    expect(puedeEditarPiso(edificio, piso, invitado)).toBe(false);
    expect(puedeEjecutarPiso(edificio, piso, invitado)).toBe(false);
  });

  it("esDueno abre todas las puertas aunque el contexto no traiga usuarioId", () => {
    const edificio = edificioConDueno();
    const piso = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "privado" });
    const ctx: ContextoPermisos = { esDueno: true };
    expect(puedeVerPiso(edificio, piso, ctx)).toBe(true);
    expect(puedeEditarPiso(edificio, piso, ctx)).toBe(true);
    expect(puedeEjecutarPiso(edificio, piso, ctx)).toBe(true);
  });

  it("sin usuarioId y sin esDueno, los permisos privados cierran todo", () => {
    const edificio = edificioConDueno();
    const piso = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "privado" });
    expect(puedeVerPiso(edificio, piso, {})).toBe(false);
    expect(puedeEditarPiso(edificio, piso, {})).toBe(false);
    expect(puedeEjecutarPiso(edificio, piso, {})).toBe(false);
  });

  it("público abre ver, editar y ejecutar a cualquier persona", () => {
    const edificio = edificioConDueno();
    const piso = pisoConPermisos({ ver: "publico", editar: "publico", ejecutar: "publico" });
    const anonimo: ContextoPermisos = {};
    const invitado: ContextoPermisos = { usuarioId: "persona-invitada" };
    expect(puedeVerPiso(edificio, piso, anonimo)).toBe(true);
    expect(puedeEditarPiso(edificio, piso, anonimo)).toBe(true);
    expect(puedeEjecutarPiso(edificio, piso, anonimo)).toBe(true);
    expect(puedeVerPiso(edificio, piso, invitado)).toBe(true);
    expect(puedeEditarPiso(edificio, piso, invitado)).toBe(true);
    expect(puedeEjecutarPiso(edificio, piso, invitado)).toBe(true);
  });

  it("cada acción se juzga por su propio nivel, sin contaminar a las otras", () => {
    const edificio = edificioConDueno();
    const piso = pisoConPermisos({ ver: "publico", editar: "privado", ejecutar: "publico" });
    const invitado: ContextoPermisos = { usuarioId: "persona-invitada" };
    expect(puedeVerPiso(edificio, piso, invitado)).toBe(true);
    expect(puedeEditarPiso(edificio, piso, invitado)).toBe(false);
    expect(puedeEjecutarPiso(edificio, piso, invitado)).toBe(true);
  });

  it("por grupo: estar en al menos un grupo abre la acción; sin grupos, no", () => {
    const edificio = edificioConDueno();
    const piso = pisoConPermisos({ ver: "grupo", editar: "grupo", ejecutar: "grupo" });
    const conGrupo: ContextoPermisos = { usuarioId: "p1", gruposUsuario: ["canal-general"] };
    const sinGrupo: ContextoPermisos = { usuarioId: "p1" };
    const grupoVacio: ContextoPermisos = { usuarioId: "p1", gruposUsuario: [] };
    expect(puedeVerPiso(edificio, piso, conGrupo)).toBe(true);
    expect(puedeEditarPiso(edificio, piso, conGrupo)).toBe(true);
    expect(puedeEjecutarPiso(edificio, piso, conGrupo)).toBe(true);
    expect(puedeVerPiso(edificio, piso, sinGrupo)).toBe(false);
    expect(puedeEditarPiso(edificio, piso, sinGrupo)).toBe(false);
    expect(puedeEjecutarPiso(edificio, piso, sinGrupo)).toBe(false);
    expect(puedeVerPiso(edificio, piso, grupoVacio)).toBe(false);
    expect(puedeEditarPiso(edificio, piso, grupoVacio)).toBe(false);
    expect(puedeEjecutarPiso(edificio, piso, grupoVacio)).toBe(false);
  });
});

describe("nivelPermisoPermitido: la pieza nunca supera al piso", () => {
  const niveles: NivelPermiso[] = ["privado", "grupo", "publico"];

  it("recorta al nivel del piso cuando la pieza pide más", () => {
    expect(nivelPermisoPermitido("publico", "privado")).toBe("privado");
    expect(nivelPermisoPermitido("publico", "grupo")).toBe("grupo");
    expect(nivelPermisoPermitido("grupo", "privado")).toBe("privado");
  });

  it("conserva el nivel de la pieza cuando no supera al del piso", () => {
    expect(nivelPermisoPermitido("privado", "publico")).toBe("privado");
    expect(nivelPermisoPermitido("grupo", "publico")).toBe("grupo");
    expect(nivelPermisoPermitido("privado", "grupo")).toBe("privado");
  });

  it("mismo nivel en pieza y piso se conserva en los tres casos", () => {
    for (const nivel of niveles) {
      expect(nivelPermisoPermitido(nivel, nivel)).toBe(nivel);
    }
  });

  it("nunca devuelve un nivel más amplio que el del piso (combinatoria completa)", () => {
    const amplitud: Record<NivelPermiso, number> = { privado: 0, grupo: 1, publico: 2 };
    for (const pieza of niveles) {
      for (const piso of niveles) {
        const permitido = nivelPermisoPermitido(pieza, piso);
        expect(amplitud[permitido]).toBeLessThanOrEqual(amplitud[piso]);
      }
    }
  });
});

function piezaConPermiso(permiso: NivelPermiso, extras: Partial<PiezaEjecutable> = {}): PiezaEjecutable {
  return {
    id: "pieza-1",
    pisoId: "piso-1",
    nombre: "Pieza de prueba",
    tipo: "bot",
    comando: "ejecutar --prueba",
    permiso,
    creadoEn: AHORA,
    ...extras,
  };
}

describe("validarPermisosPieza y sanitizarPermisoPieza", () => {
  it("detecta la pieza pública en un piso privado (permiso más amplio que el piso)", () => {
    const piso = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "privado" });
    const pieza = piezaConPermiso("publico");
    expect(validarPermisosPieza(piso, pieza)).toBe(false);
  });

  it("detecta la pieza de grupo en un piso privado y la pública en uno de grupo", () => {
    const pisoPrivado = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "privado" });
    const pisoGrupo = pisoConPermisos({ ver: "grupo", editar: "grupo", ejecutar: "grupo" });
    expect(validarPermisosPieza(pisoPrivado, piezaConPermiso("grupo"))).toBe(false);
    expect(validarPermisosPieza(pisoGrupo, piezaConPermiso("publico"))).toBe(false);
  });

  it("acepta la pieza cuando no supera el permiso de ejecución de su piso", () => {
    const pisoPublico = pisoConPermisos({ ver: "publico", editar: "publico", ejecutar: "publico" });
    const pisoGrupo = pisoConPermisos({ ver: "grupo", editar: "grupo", ejecutar: "grupo" });
    const pisoPrivado = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "privado" });
    expect(validarPermisosPieza(pisoPublico, piezaConPermiso("publico"))).toBe(true);
    expect(validarPermisosPieza(pisoPublico, piezaConPermiso("grupo"))).toBe(true);
    expect(validarPermisosPieza(pisoPublico, piezaConPermiso("privado"))).toBe(true);
    expect(validarPermisosPieza(pisoGrupo, piezaConPermiso("grupo"))).toBe(true);
    expect(validarPermisosPieza(pisoGrupo, piezaConPermiso("privado"))).toBe(true);
    expect(validarPermisosPieza(pisoPrivado, piezaConPermiso("privado"))).toBe(true);
  });

  it("la regla se juzga sobre ejecutar, no sobre ver ni editar", () => {
    const piso = pisoConPermisos({ ver: "publico", editar: "publico", ejecutar: "privado" });
    expect(validarPermisosPieza(piso, piezaConPermiso("publico"))).toBe(false);
    expect(validarPermisosPieza(piso, piezaConPermiso("grupo"))).toBe(false);
    const pisoAlReves = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "publico" });
    expect(validarPermisosPieza(pisoAlReves, piezaConPermiso("publico"))).toBe(true);
  });

  it("sanitizar recorta el permiso de la pieza sin tocar el resto de campos", () => {
    const piso = pisoConPermisos({ ver: "privado", editar: "privado", ejecutar: "privado" });
    const pieza = piezaConPermiso("publico");
    const limpia = sanitizarPermisoPieza(piso, pieza);
    expect(limpia.permiso).toBe("privado");
    expect(limpia.id).toBe(pieza.id);
    expect(limpia.nombre).toBe(pieza.nombre);
    expect(limpia.tipo).toBe(pieza.tipo);
    expect(limpia.comando).toBe(pieza.comando);
    expect(limpia.pisoId).toBe(pieza.pisoId);
    expect(validarPermisosPieza(piso, limpia)).toBe(true);
  });

  it("sanitizar devuelve la misma pieza cuando ya cumple la regla", () => {
    const piso = pisoConPermisos({ ver: "grupo", editar: "grupo", ejecutar: "grupo" });
    const pieza = piezaConPermiso("grupo");
    expect(sanitizarPermisoPieza(piso, pieza)).toBe(pieza);
  });

  it("sanitizar sobre un piso de grupo recorta lo público a grupo", () => {
    const piso = pisoConPermisos({ ver: "grupo", editar: "grupo", ejecutar: "grupo" });
    const limpia = sanitizarPermisoPieza(piso, piezaConPermiso("publico"));
    expect(limpia.permiso).toBe("grupo");
    expect(validarPermisosPieza(piso, limpia)).toBe(true);
  });
});
