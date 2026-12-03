import { describe, it, expect } from "vitest";
import {
  FORMATOS_DISENO,
  agruparAdjuntosPorFormato,
  etiquetaFormatoDiseno,
  normalizarAdjuntosDiseno,
  type AdjuntoCanalDiseno,
} from "../archivos-canal-diseno";

const adjunto = (o: Partial<AdjuntoCanalDiseno> = {}): AdjuntoCanalDiseno => ({
  nombre: "pieza", formato: "imagen", tamano: 0, ruta_capa: "", url_biblioteca: "", url_visor: "", url_drive: "", ...o,
});

describe("etiquetaFormatoDiseno", () => {
  it("etiqueta los doce formatos en español y con acentos", () => {
    const etiquetas = ["Vector SVG", "Imagen", "Vídeo", "Audio", "Línea de tiempo", "Blender 3D", "LUT de color", "HTML HyperFrames", "JSON", "Markdown", "CSV", "Archivo"];
    expect(FORMATOS_DISENO).toHaveLength(12);
    expect(FORMATOS_DISENO.map(etiquetaFormatoDiseno)).toEqual(etiquetas);
  });
});

describe("normalizarAdjuntosDiseno", () => {
  it("construye el enlace principal a Biblioteca y conserva Drive como respaldo", () => {
    const [a] = normalizarAdjuntosDiseno([{
      nombre: "foto final.png", formato: "imagen", tamano: 2048, ruta_capa: "PAZ1202/fotos/foto final.png",
      url_visor: "https://starseed-os.vercel.app/visor/1", url_drive: "https://drive.google.com/file/d/abc",
    }]);
    expect(a).toEqual({
      nombre: "foto final.png", formato: "imagen", tamano: 2048, ruta_capa: "PAZ1202/fotos/foto final.png",
      url_biblioteca: "/library?tab=personal&capa=produccion-starseed&ruta=PAZ1202%2Ffotos%2Ffoto%20final.png",
      url_visor: "https://starseed-os.vercel.app/visor/1", url_drive: "https://drive.google.com/file/d/abc",
    });
  });

  it("infiere el formato por extensión cuando falta o no es válido, y deriva el nombre", () => {
    const lista = normalizarAdjuntosDiseno([
      { ruta_capa: "a/logo.svg" }, { ruta_capa: "a/render.blend" }, { ruta_capa: "a/look.cube" },
      { ruta_capa: "a/plano.html" }, { ruta_capa: "a/datos.json" }, { nombre: "notas.md" },
      { nombre: "tabla.tsv" }, { nombre: "clip.MP4" }, { nombre: "voz.mp3" },
      { ruta_capa: "a/corte.otio" }, { nombre: "raro.zzz", formato: "no-existe" },
    ]);
    expect(lista.map((a) => a.formato)).toEqual([
      "vector-svg", "blender-3d", "lut", "hyperframes-html", "json", "markdown",
      "csv", "video", "audio", "timeline", "archivo",
    ]);
    expect(lista[0]?.nombre).toBe("logo.svg");
  });

  it("respeta el formato declarado cuando es válido y acota el tamaño", () => {
    const [a, b, c] = normalizarAdjuntosDiseno([
      { nombre: "x.png", formato: "archivo", tamano: "1536" }, { nombre: "y", formato: "imagen", tamano: -4 },
      { nombre: "z", tamano: Number.NaN },
    ]);
    expect([a?.formato, a?.tamano, b?.tamano, c?.tamano]).toEqual(["archivo", 1536, 0, 0]);
  });

  it("rechaza rutas absolutas, de casa y con «..»; sin ruta no hay enlace a Biblioteca", () => {
    const lista = normalizarAdjuntosDiseno([
      { nombre: "a.svg", ruta_capa: "/Users/alex/a.svg", url_drive: "https://drive.google.com/a" },
      { nombre: "b.svg", ruta_capa: "~/b.svg" },
      { nombre: "c.svg", ruta_capa: "C:\\Users\\alex\\c.svg" },
      { nombre: "d.svg", ruta_capa: "produccion/../d.svg" },
      { nombre: "e.svg", ruta_capa: "./sub/e.svg" },
    ]);
    expect(lista.map((a) => a.ruta_capa)).toEqual(["", "", "", "", "sub/e.svg"]);
    expect(lista[0]?.url_biblioteca).toBe("");
    expect(lista[0]?.url_drive).toBe("https://drive.google.com/a");
    expect(lista[4]?.url_biblioteca).toBe(
      "/library?tab=personal&capa=produccion-starseed&ruta=sub%2Fe.svg",
    );
  });

  it("solo acepta enlaces http(s) o rutas locales seguras", () => {
    const [a] = normalizarAdjuntosDiseno([{ nombre: "seguro.svg", url_drive: "https://drive.google.com/file/d/1", url_visor: "javascript:alert(1)" }]);
    expect([a?.url_drive, a?.url_visor]).toEqual(["https://drive.google.com/file/d/1", ""]);
    const [b] = normalizarAdjuntosDiseno([{ nombre: "b.svg", url_drive: "//evil.example/x", url_visor: "/visor/b?x=1" }]);
    expect([b?.url_drive, b?.url_visor]).toEqual(["", "/visor/b?x=1"]);
    const [c] = normalizarAdjuntosDiseno([{ nombre: "c.svg", url_drive: "https://user:clave@drive.google.com/x" }]);
    expect(c?.url_drive).toBe("");
  });

  it("ignora entradas que no son adjuntos y devuelve [] si la entrada no es una lista", () => {
    expect(normalizarAdjuntosDiseno(null)).toEqual([]);
    expect(normalizarAdjuntosDiseno("x")).toEqual([]);
    expect(normalizarAdjuntosDiseno({ nombre: "suelto.svg" })).toEqual([]);
    const lista = normalizarAdjuntosDiseno([
      null,
      42,
      "texto",
      [],
      { formato: "imagen" },
      { nombre: "  " },
      { nombre: "ok.svg" },
    ]);
    expect(lista).toHaveLength(1);
    expect(lista[0]?.nombre).toBe("ok.svg");
  });
});

describe("agruparAdjuntosPorFormato", () => {
  it("devuelve los doce grupos en orden fijo y reparte sin perder el orden", () => {
    const grupos = agruparAdjuntosPorFormato([
      adjunto({ nombre: "a", formato: "imagen" }),
      adjunto({ nombre: "b", formato: "video" }),
      adjunto({ nombre: "c", formato: "imagen" }),
    ]);
    expect(Object.keys(grupos)).toEqual([...FORMATOS_DISENO]);
    expect(grupos.imagen.map((a) => a.nombre)).toEqual(["a", "c"]);
    expect(grupos.video.map((a) => a.nombre)).toEqual(["b"]);
    expect(grupos.audio).toEqual([]);
  });

  it("con lista vacía deja todos los grupos vacíos", () => {
    const grupos = agruparAdjuntosPorFormato([]);
    expect(FORMATOS_DISENO.every((f) => grupos[f].length === 0)).toBe(true);
  });
});
