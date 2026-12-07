// Pruebas puras de la navegación de la capa «Producción StarSeed» (BIB1206).
// Entrada → salida: no toca disco, red ni procesos; la lectura real la hace la API.
import { describe, it, expect } from "vitest";
import {
  CAPA_PRODUCCION,
  construirEntradasCapa,
  enlaceDriveCapa,
  formatoVistaPorNombre,
  migasDeRuta,
  normalizarRutaCapa,
  planLecturaCapa,
  resolverUbicacionCapa,
} from "../capa-navegacion";

describe("normalizarRutaCapa", () => {
  it("limpia barras y quita el prefijo de la capa", () => {
    expect(normalizarRutaCapa("produccion-starseed/4 · Identidad/")).toBe("4 · Identidad");
    expect(normalizarRutaCapa("produccion-starseed")).toBe("");
    expect(normalizarRutaCapa("  carpeta/archivo.png  ")).toBe("carpeta/archivo.png");
  });

  it("rechaza rutas que se salen de la capa", () => {
    expect(normalizarRutaCapa("../secretos")).toBeNull();
    expect(normalizarRutaCapa("carpeta/../../fuera")).toBeNull();
    expect(normalizarRutaCapa("%2e%2e/secretos")).toBeNull();
    expect(normalizarRutaCapa("/etc/passwd")).toBeNull();
    expect(normalizarRutaCapa("C:\\Windows\\system32")).toBeNull();
    expect(normalizarRutaCapa("carpeta\0archivo")).toBeNull();
  });

  it("trata la entrada vacía como la raíz", () => {
    expect(normalizarRutaCapa("")).toBe("");
    expect(normalizarRutaCapa(null)).toBe("");
    expect(normalizarRutaCapa(undefined)).toBe("");
  });
});

describe("resolverUbicacionCapa", () => {
  it("solo abre la capa de Producción StarSeed", () => {
    expect(resolverUbicacionCapa("otra-capa", "x", null)).toBeNull();
    expect(resolverUbicacionCapa(null, "x", null)).toBeNull();
  });

  it("deduce la carpeta del archivo y conserva su vista previa", () => {
    const ubicacion = resolverUbicacionCapa(
      CAPA_PRODUCCION,
      "4 · Identidad y personajes/Avatares de Astraura/Aurora",
      "4 · Identidad y personajes/Avatares de Astraura/Aurora/aurora.png",
    );
    expect(ubicacion).toEqual({
      capa: CAPA_PRODUCCION,
      ruta: "4 · Identidad y personajes/Avatares de Astraura/Aurora",
      archivo: "4 · Identidad y personajes/Avatares de Astraura/Aurora/aurora.png",
    });
  });

  it("rechaza una ruta insegura aunque la capa sea válida", () => {
    expect(resolverUbicacionCapa(CAPA_PRODUCCION, "..", null)).toBeNull();
    expect(resolverUbicacionCapa(CAPA_PRODUCCION, "", "/etc/passwd")).toBeNull();
  });

  it("resuelve un archivo suelto dentro de la carpeta pedida", () => {
    expect(resolverUbicacionCapa(CAPA_PRODUCCION, "Aurora", "aurora.png")).toEqual({
      capa: CAPA_PRODUCCION,
      ruta: "Aurora",
      archivo: "Aurora/aurora.png",
    });
  });
});

describe("formatoVistaPorNombre", () => {
  it("reconoce imagen, vídeo, markdown y audio por extensión", () => {
    expect(formatoVistaPorNombre("aurora.PNG")).toBe("imagen");
    expect(formatoVistaPorNombre("intro.mp4")).toBe("video");
    expect(formatoVistaPorNombre("ficha.md")).toBe("markdown");
    expect(formatoVistaPorNombre("voz.wav")).toBe("audio");
    expect(formatoVistaPorNombre("guion.pdf")).toBe("pdf");
    expect(formatoVistaPorNombre("notas.txt")).toBe("texto");
    expect(formatoVistaPorNombre("sin-extension")).toBe("otro");
  });

  it("ignora la query al leer la extensión", () => {
    expect(formatoVistaPorNombre("https://x/aurora.png?raw=1")).toBe("imagen");
  });
});

describe("planLecturaCapa", () => {
  it("asigna el mime correcto a imagen y markdown", () => {
    expect(planLecturaCapa("aurora.png")?.mime).toBe("image/png");
    expect(planLecturaCapa("ficha.md")?.mime).toContain("text/markdown");
  });

  it("rechaza ejecutables y rutas inseguras", () => {
    expect(planLecturaCapa("instalar.sh")).toBeNull();
    expect(planLecturaCapa("../fuera.png")).toBeNull();
    expect(planLecturaCapa("/etc/passwd")).toBeNull();
  });

  it("sirve el HTML como descarga, nunca en línea", () => {
    expect(planLecturaCapa("index.html")?.inline).toBe(false);
    expect(planLecturaCapa("aurora.png")?.inline).toBe(true);
  });
});

describe("construirEntradasCapa", () => {
  it("ordena carpetas primero y calcula la ruta de cada entrada", () => {
    const entradas = construirEntradasCapa("Aurora", [
      { nombre: "b.png", esCarpeta: false, tamanoBytes: 2048 },
      { nombre: "Referencias", esCarpeta: true },
      { nombre: "a.png", esCarpeta: false, tamanoBytes: 1024 },
    ]);
    expect(entradas.map((e) => e.nombre)).toEqual(["Referencias", "a.png", "b.png"]);
    expect(entradas[1].ruta).toBe("Aurora/a.png");
    expect(entradas[1].tipo).toBe("archivo");
    expect(entradas[0].tipo).toBe("carpeta");
  });

  it("descarta nombres que intentan salir o romper la ruta", () => {
    const entradas = construirEntradasCapa("", [
      { nombre: "..", esCarpeta: true },
      { nombre: "a/b", esCarpeta: true },
      { nombre: "", esCarpeta: false },
      { nombre: "bien.md", esCarpeta: false },
    ]);
    expect(entradas.map((e) => e.nombre)).toEqual(["bien.md"]);
  });
});

describe("migasDeRuta", () => {
  it("construye las migas acumuladas desde la raíz", () => {
    expect(migasDeRuta("4 · Identidad/Avatares/Aurora")).toEqual([
      { nombre: "4 · Identidad", ruta: "4 · Identidad" },
      { nombre: "Avatares", ruta: "4 · Identidad/Avatares" },
      { nombre: "Aurora", ruta: "4 · Identidad/Avatares/Aurora" },
    ]);
    expect(migasDeRuta("")).toEqual([]);
  });
});

describe("enlaceDriveCapa", () => {
  it("abre la búsqueda de Drive en el árbol gemelo", () => {
    const enlace = enlaceDriveCapa("4 · Identidad/Aurora");
    expect(enlace).toContain("https://drive.google.com/drive/search?q=");
    expect(decodeURIComponent(enlace || "")).toContain("Producción StarSeed/4 · Identidad/Aurora");
  });

  it("no inventa enlace para rutas inseguras", () => {
    expect(enlaceDriveCapa("../fuera")).toBeNull();
  });
});
