import { describe, expect, it } from "vitest";
import {
  agregarResaltado,
  limpiarRuta,
  leerResaltados,
  quitarResaltado,
} from "../resaltados";

interface AlmacenTest {
  datos: Record<string, string>;
  getItem: (clave: string) => string | null;
  setItem: (clave: string, valor: string) => void;
  removeItem: (clave: string) => void;
  clear: () => void;
}

function crearAlmacen(): AlmacenTest {
  const datos: Record<string, string> = {};
  return {
    datos,
    getItem: (k: string) => datos[k] ?? null,
    setItem: (k: string, v: string) => {
      datos[k] = v;
    },
    removeItem: (k: string) => {
      delete datos[k];
    },
    clear: () => {
      for (const k in datos) delete datos[k];
    },
  };
}

const CLAVE = "starseed.seleccion.resaltados.v1";

describe("resaltados", () => {
  describe("leerResaltados", () => {
    it("devuelve [] si el almacén está vacío", () => {
      const almacen = crearAlmacen();
      const resultado = leerResaltados(almacen as any, "/pagina/1");
      expect(resultado).toEqual([]);
    });

    it("devuelve [] si el JSON está corrupto", () => {
      const almacen = crearAlmacen();
      almacen.setItem(CLAVE, "{corrupto: no json}");
      const resultado = leerResaltados(almacen as any, "/pagina/1");
      expect(resultado).toEqual([]);
    });

    it("devuelve [] para una ruta sin resaltados", () => {
      const almacen = crearAlmacen();
      almacen.setItem(CLAVE, JSON.stringify({
        "/otra-ruta": [{ id: "1", texto: "texto", antes: "", despues: "", color: "amarillo", t: 100 }],
      }));
      const resultado = leerResaltados(almacen as any, "/pagina/1");
      expect(resultado).toEqual([]);
    });

    it("devuelve los resaltados de una ruta", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      const resaltados = [
        { id: "1", texto: "texto1", antes: "ant1", despues: "des1", color: "amarillo" as const, t: ahora },
        { id: "2", texto: "texto2", antes: "ant2", despues: "des2", color: "verde" as const, t: ahora + 100 },
      ];
      almacen.setItem(CLAVE, JSON.stringify({
        "/pagina/1": resaltados,
      }));
      const resultado = leerResaltados(almacen as any, "/pagina/1");
      expect(resultado).toHaveLength(2);
      expect(resultado[0]?.id).toBe("1");
      expect(resultado[1]?.id).toBe("2");
    });
  });

  describe("agregarResaltado", () => {
    it("no guarda si el texto está vacío o solo espacios", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      const resultado = agregarResaltado(almacen as any, "/pagina/1", { texto: "   ", antes: "", despues: "", color: "amarillo", esClave: false, editable: false }, ahora);
      expect(resultado).toBe(false);
    });

    it("no guarda si esClave es true", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      const resultado = agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: "", despues: "", color: "amarillo", esClave: true, editable: false }, ahora);
      expect(resultado).toBe(false);
    });

    it("no guarda si editable es true", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      const resultado = agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: "", despues: "", color: "amarillo", esClave: false, editable: true }, ahora);
      expect(resultado).toBe(false);
    });

    it("recorta texto a 300 caracteres", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      const textoLargo = "a".repeat(500);
      agregarResaltado(almacen as any, "/pagina/1", { texto: textoLargo, antes: "", despues: "", color: "amarillo", esClave: false, editable: false }, ahora);
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados[0]?.texto.length).toBe(300);
    });

    it("recorta antes a 40 caracteres", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      const antesLargo = "b".repeat(100);
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: antesLargo, despues: "", color: "amarillo", esClave: false, editable: false }, ahora);
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados[0]?.antes.length).toBe(40);
    });

    it("recorta despues a 40 caracteres", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      const despuesLargo = "d".repeat(100);
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: "", despues: despuesLargo, color: "amarillo", esClave: false, editable: false }, ahora);
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados[0]?.despues.length).toBe(40);
    });

    it("genera id estable basado en ruta+texto+antes", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto único", antes: "contexto", despues: "", color: "verde", esClave: false, editable: false }, ahora);
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto único", antes: "contexto", despues: "", color: "azul", esClave: false, editable: false }, ahora);
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados).toHaveLength(1);
      expect(resaltados[0]?.color).toBe("verde");
    });

    it("no duplica el mismo id", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: "antes", despues: "", color: "amarillo", esClave: false, editable: false }, ahora);
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: "antes", despues: "", color: "verde", esClave: false, editable: false }, ahora);
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados).toHaveLength(1);
    });

    it("descarta el resaltado más antiguo al superar 200 por ruta", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      for (let i = 0; i < 201; i++) {
        agregarResaltado(almacen as any, "/pagina/1", { texto: `texto-${i}`, antes: "", despues: "", color: "amarillo", esClave: false, editable: false }, ahora + i);
      }
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados).toHaveLength(200);
      const ids = resaltados.map((r) => r.id);
      expect(ids).not.toContain("0");
    });

    it("descarta la ruta más vieja al superar 50 rutas", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      for (let i = 0; i < 51; i++) {
        agregarResaltado(almacen as any, `/pagina/${i}`, { texto: `texto-${i}`, antes: "", despues: "", color: "amarillo", esClave: false, editable: false }, ahora + i);
      }
      const resaltados = leerResaltados(almacen as any, "/pagina/50");
      expect(resaltados).toHaveLength(1);
    });

    it("maneja JSON corrupto sin propagar error", () => {
      const almacen = crearAlmacen();
      almacen.setItem(CLAVE, "{invalid json");
      const ahora = Date.now();
      const resultado = agregarResaltado(almacen as any, "/pagina/1", { texto: "nuevo", antes: "", despues: "", color: "azul", esClave: false, editable: false }, ahora);
      expect(resultado).toBe(true);
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados).toHaveLength(1);
    });
  });

  describe("quitarResaltado", () => {
    it("elimina el resaltado por id", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: "", despues: "", color: "amarillo", esClave: false, editable: false }, ahora);
      const resaltados = leerResaltados(almacen as any, "/pagina/1");
      expect(resaltados).toHaveLength(1);
      const id = resaltados[0]?.id;
      quitarResaltado(almacen as any, "/pagina/1", id!);
      const despues = leerResaltados(almacen as any, "/pagina/1");
      expect(despues).toHaveLength(0);
    });
  });

  describe("limpiarRuta", () => {
    it("elimina todos los resaltados de una ruta", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto1", antes: "", despues: "", color: "amarillo", esClave: false, editable: false }, ahora);
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto2", antes: "", despues: "", color: "verde", esClave: false, editable: false }, ahora);
      agregarResaltado(almacen as any, "/pagina/2", { texto: "texto3", antes: "", despues: "", color: "azul", esClave: false, editable: false }, ahora);
      const antes = leerResaltados(almacen as any, "/pagina/1");
      expect(antes).toHaveLength(2);
      limpiarRuta(almacen as any, "/pagina/1");
      expect(leerResaltados(almacen as any, "/pagina/1")).toHaveLength(0);
      expect(leerResaltados(almacen as any, "/pagina/2")).toHaveLength(1);
    });

    it("no afecta otras rutas", () => {
      const almacen = crearAlmacen();
      const ahora = Date.now();
      agregarResaltado(almacen as any, "/pagina/1", { texto: "texto", antes: "", despues: "", color: "amarillo", esClave: false, editable: false }, ahora);
      limpiarRuta(almacen as any, "/pagina/2");
      expect(leerResaltados(almacen as any, "/pagina/1")).toHaveLength(1);
    });
  });
});