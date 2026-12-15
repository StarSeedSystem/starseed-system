import { describe, expect, it } from "vitest";
import {
  serializarEdificio,
  deserializarEdificio,
  migrarEdificioAlmacenado,
} from "../guardado";
import { edificioDeEntidad } from "../plantillas";
import { validarEdificio } from "../modelo";

describe("guardado de edificios", () => {
  const ahora = 1_750_000_000_000;

  it("serializa y deserializa un edificio con ámbito de entidad nuevo", () => {
    const edfOriginal = edificioDeEntidad("proyecto", "proj-1", "Mi Proyecto", "dueno-1", ahora);
    expect(validarEdificio(edfOriginal)).toHaveLength(0);

    const serializado = serializarEdificio(edfOriginal);
    const deserializado = deserializarEdificio(serializado);

    expect(deserializado).not.toBeNull();
    expect(deserializado!.ambito).toBe("proyecto");
    expect(deserializado!.nombre).toBe("Mi Proyecto");
    expect(deserializado!.dueno).toBe("dueno-1");
  });

  it("preserva el ámbito durante serialización/deserialización de todos los 8 ámbitos de entidad", () => {
    const ambitos = ["pagina", "grupo", "comunidad", "entidad", "organizacion", "proyecto", "evento", "publicacion"] as const;

    for (const ambito of ambitos) {
      const edfOriginal = edificioDeEntidad(ambito, `id-${ambito}`, `Test ${ambito}`, "dueno-1", ahora);
      const serializado = serializarEdificio(edfOriginal);
      const deserializado = deserializarEdificio(serializado);

      expect(deserializado).not.toBeNull();
      expect(deserializado!.ambito).toBe(ambito);
    }
  });

  it("el edificio deserializado es válido según validarEdificio", () => {
    const edfOriginal = edificioDeEntidad("evento", "evt-1", "Evento Test", "dueno-1", ahora);
    const serializado = serializarEdificio(edfOriginal);
    const deserializado = deserializarEdificio(serializado);

    const errores = deserializado ? validarEdificio(deserializado) : [];
    expect(errores).toHaveLength(0);
  });

  it("migración maneja edificio plano (sin versión)", () => {
    const edfOriginal = edificioDeEntidad("entidad", "ent-1", "Test", "dueno-1", ahora);
    const jsonPlano = JSON.stringify({
      id: edfOriginal.id,
      nombre: edfOriginal.nombre,
      descripcion: edfOriginal.descripcion,
      dueno: edfOriginal.dueno,
      ambito: edfOriginal.ambito,
      pisos: edfOriginal.pisos,
      vinculos: edfOriginal.vinculos,
      creadoEn: edfOriginal.creadoEn,
      actualizadoEn: edfOriginal.actualizadoEn,
    });

    const migrado = migrarEdificioAlmacenado(JSON.parse(jsonPlano));
    expect(migrado).not.toBeNull();
    expect(migrado!.ambito).toBe("entidad");
  });
});