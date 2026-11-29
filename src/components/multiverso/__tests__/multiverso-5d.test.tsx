import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));

import { anadirArista, anadirNodo, crearGrafo, type Nodo } from "@/lib/ramas4d/modelo";
import { enfocarPerspectiva, centrosDe } from "../perspectiva";
import Multiverso5D, { capasPresentes, estrellaDe, grafoHasta, rangoDeTiempo } from "../multiverso-5d";
import { PLANTILLAS_REGISTRO, obtenerPlantilla, nodosCount, aristasCount } from "@/lib/ramas4d/plantillas/todas";

function nodo(id: string, dueno: string, alcance: Nodo["alcance"], t = 1000, tipo: Nodo["tipo"] = "cerebro"): Nodo {
  return { id, tipo, titulo: id, formato: "texto", ref: `/x/${id}`, alcance, dueno, capas: ["educativo"], t_creado: t, t_actividad: t + 10, peso: 1, etiquetas: [] };
}

function universoSimulado() {
  const g = crearGrafo();
  anadirNodo(g, nodo("yo-1", "yo", "privado", 1000, "neurona"));
  anadirNodo(g, nodo("yo-2", "yo", "publico", 2000));
  anadirNodo(g, nodo("otro-pub", "otro", "publico", 3000));
  anadirNodo(g, nodo("otro-priv", "otro", "privado", 4000));
  anadirNodo(g, nodo("lejos", "otro2", "publico", 5000));
  anadirArista(g, { de: "yo-1", a: "yo-2", tipo: "contiene", t: 1, intensidad: 1 });
  anadirArista(g, { de: "yo-2", a: "otro-pub", tipo: "cita", t: 1, intensidad: 1 });
  return g;
}

describe("perspectiva relativa", () => {
  it("lo privado ajeno nunca aparece, sea cual sea la perspectiva", () => {
    const g = enfocarPerspectiva(universoSimulado(), "yo", { uid: "yo" });
    expect(g.nodos.has("otro-priv")).toBe(false);
    expect(g.nodos.has("yo-1")).toBe(true);
  });

  it("centra en quien mira y recorta lo lejano", () => {
    const g = enfocarPerspectiva(universoSimulado(), "yo", { uid: "yo" }, 1);
    expect([...g.nodos.keys()].sort()).toEqual(["otro-pub", "yo-1", "yo-2"]);
  });

  it("sin centro propio devuelve el universo visible completo", () => {
    expect(centrosDe("grupo", { uid: "yo" })).toEqual([]);
    expect(enfocarPerspectiva(universoSimulado(), "grupo", { uid: "yo" }).nodos.size).toBe(4);
  });
});

describe("ayudas del universo", () => {
  it("tiempo, capas y estrella", () => {
    const g = universoSimulado();
    expect(rangoDeTiempo(g)).toEqual({ t0: 1000, t1: 5010 });
    expect(grafoHasta(g, 2500).nodos.size).toBe(2);
    expect(grafoHasta(g, null)).toBe(g);
    expect(capasPresentes(g)[0]).toEqual({ capa: "educativo", cuenta: 5 });
    expect(estrellaDe(g, "yo")).toBe("yo-1");
  });
});

describe("montaje con datos simulados", () => {
  it("pinta cabecera, dimensiones, perspectivas y recuento", () => {
    render(<Multiverso5D grafoSimulado={universoSimulado()} contextoSimulado={{ uid: "yo" }} />);
    expect(screen.getByRole("heading", { name: "Multiverso 5D" })).toBeTruthy();
    expect(screen.getByLabelText("Las cinco dimensiones")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Mi grupo" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Educación" })).toBeTruthy();
    expect(screen.getByText(/cuerpos ·/)).toBeTruthy();
  });
});

describe("registro de plantillas Multiverso 5D", () => {
  it("PLANTILLAS_REGISTRO contiene educacion y cerebros", () => {
    const ids = PLANTILLAS_REGISTRO.map((p) => p.id);
    expect(ids).toContain("educacion");
    expect(ids).toContain("cerebros");
  });

  it("cada plantilla tiene titulo, descripcion, capaPrincipal y fuenteIcono", () => {
    for (const plantilla of PLANTILLAS_REGISTRO) {
      expect(plantilla.id).toMatch(/^(educacion|cerebros)$/);
      expect(plantilla.titulo).toBeTruthy();
      expect(plantilla.descripcion).toBeTruthy();
      expect(plantilla.capaPrincipal).toBeTruthy();
      expect(plantilla.fuenteIcono).toMatch(/^(graduacion|cerebro)$/);
    }
  });

  it("obtenerPlantilla devuelve la configuracion correcta", () => {
    const educacion = obtenerPlantilla("educacion");
    expect(educacion?.id).toBe("educacion");
    expect(educacion?.titulo).toBe("Educación");

    const cerebros = obtenerPlantilla("cerebros");
    expect(cerebros?.id).toBe("cerebros");
    expect(cerebros?.titulo).toBe("Cerebros");
  });

  it("nodosCount y aristasCount calculan correctamente", () => {
    const g = universoSimulado();
    expect(nodosCount(g)).toBe(5);
    expect(aristasCount(g)).toBe(2);
  });

  it("las plantillas tienen descripcion coherente con su capa principal", () => {
    const educacion = obtenerPlantilla("educacion");
    expect(educacion?.capaPrincipal).toBe("educacion");

    const cerebros = obtenerPlantilla("cerebros");
    expect(cerebros?.capaPrincipal).toBe("cerebros");
  });
});
