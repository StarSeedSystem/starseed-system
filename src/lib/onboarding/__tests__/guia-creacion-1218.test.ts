/**
 * GUI1218B-d2 · la guía completa explica lo que trae el contrato 1218
 * (`architecture/centro-creacion-biblioteca-calendarios-1218.md`, §1 a §4): Centro de Creación, Diseños y
 * Proyectos, la app Calendario, las reseñas y reportes de la Biblioteca y la tabla de pruebas.
 *
 * Guardia: si una entrada desaparece, cambia de capítulo, pierde una idea del contrato o lleva a una ruta
 * que no existe, falla. No cubre el buscador de Ajustes (`settings-search.tsx`).
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { PASOS_GUIA, pasoPorId, type CapituloId } from "../guia-completa";

const APP = join(__dirname, "..", "..", "..", "app", "(app)");

interface Entrada {
  id: string;
  capitulo: CapituloId;
  ruta: string;
  titulo: RegExp;
  /** Lo que el texto completo tiene que explicar. */
  explica: readonly RegExp[];
}

const ENTRADAS: readonly Entrada[] = [
  {
    id: "centro-creacion",
    capitulo: "espacio",
    ruta: "/crear",
    titulo: /Centro de Creación/,
    explica: [/pestañas son editables/, /ventana movible/, /clic derecho/, /versión alternativa/, /Astraura/, /Protomolécula/],
  },
  {
    id: "disenos-proyectos",
    capitulo: "espacio",
    ruta: "/crear",
    titulo: /Diseños y Proyectos/,
    explica: [/identidades gráficas/, /Proyectos/, /calendario/, /colaborar en vivo/, /presencia/],
  },
  {
    id: "calendario",
    capitulo: "espacio",
    ruta: "/calendario",
    titulo: /Calendario.*externos/,
    explica: [/\/calendario/, /\.ics/, /CalDAV/, /Google o Microsoft/, /no finge conexión/],
  },
  {
    id: "resenas-reportes",
    capitulo: "libreria",
    ruta: "/library",
    titulo: /Reseñas y reportes/,
    explica: [/cada versión/, /privado/, /nunca aparece en los comentarios/, /visor de versiones/],
  },
  {
    id: "tabla-pruebas",
    capitulo: "genesis",
    ruta: "/genesis",
    titulo: /tabla de pruebas de MetaGenesis/,
    explica: [/filtrar/, /notas/, /evidencia/, /Solo el dueño/, /ningún agente/],
  },
];

describe("guía completa · entradas del contrato 1218", () => {
  it.each(ENTRADAS)("«$id» está en su capítulo y explica lo suyo", ({ id, capitulo, titulo, explica }) => {
    const paso = pasoPorId(id);
    expect(paso, `falta la entrada «${id}» en la guía`).toBeDefined();
    expect(paso!.capitulo).toBe(capitulo);
    expect(paso!.titulo).toMatch(titulo);
    for (const idea of explica) expect(paso!.texto).toMatch(idea);
    expect(paso!.voz.length).toBeGreaterThan(0);
    expect(paso!.voz.length).toBeLessThan(paso!.texto.length);
  });

  it.each(ENTRADAS)("«$id» lleva a $ruta, que existe en la aplicación", ({ id, ruta }) => {
    const paso = pasoPorId(id);
    expect(paso?.ruta).toBe(ruta);
    expect(paso?.irEtiqueta).toBeTruthy();
    expect(existsSync(join(APP, ruta, "page.tsx")), `no hay página en ${ruta}`).toBe(true);
  });

  it("cada entrada sale una sola vez en el recorrido", () => {
    for (const { id } of ENTRADAS) {
      expect(PASOS_GUIA.filter((p) => p.id === id)).toHaveLength(1);
    }
  });
});
