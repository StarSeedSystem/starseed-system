import { describe, it, expect, vi } from "vitest";
import { ColaSubtitulos, partirSubtitulo } from "../subtitulos-vivos";

describe("partirSubtitulo", () => {
  it("debe partir texto respetando max y maximo 2 lineas", () => {
    const lineas = partirSubtitulo("Hola mundo este es un texto muy largo para probar el corte de subtitulos", 20);
    expect(lineas.length).toBeLessThanOrEqual(2);
    for (const l of lineas) {
      expect(l.length).toBeLessThanOrEqual(20);
    }
  });

  it("debe recortar con puntos suspensivos si excede dos lineas", () => {
    const textoLargo = "Esta es una cadena extremadamente larga que definitivamente ocupa mucho mas de dos lineas completas de subtitulo para verificar que se trunca correctamente con puntos suspensivos al final de la segunda linea.";
    const lineas = partirSubtitulo(textoLargo, 15);
    expect(lineas.length).toBe(2);
    expect(lineas[1].endsWith("…")).toBe(true);
  });
});

describe("ColaSubtitulos", () => {
  it("debe mantener el orden de los subtítulos", async () => {
    const traducir = vi.fn().mockResolvedValue("Traducido");
    const cola = new ColaSubtitulos(traducir);
    
    cola.alFragmento({ id: 1, texto: "Hola", final: true, t: 100 });
    cola.alFragmento({ id: 2, texto: "Mundo", final: true, t: 200 });
    
    cola.tick(300);
    await cola.alTerminar();
    
    const visibles = cola.visibles();
    expect(visibles[0].id).toBe(1);
    expect(visibles[1].id).toBe(2);
  });

  it("no debe disparar dos traducciones para un parcial repetido", async () => {
    let llamadas = 0;
    const traducir = async (t: string) => {
      llamadas++;
      return "tr: " + t;
    };
    const cola = new ColaSubtitulos(traducir);

    cola.alFragmento({ id: 1, texto: "Texto parcial", final: false, t: 100 });
    cola.alFragmento({ id: 1, texto: "Texto parcial", final: false, t: 200 });
    cola.tick(900);

    await cola.alTerminar();
    expect(llamadas).toBeLessThanOrEqual(1);
  });

  it("debe limitar a máximo 2 traducciones simultáneas", async () => {
    let enVuelo = 0;
    let maxVuelo = 0;
    const traducir = async (t: string) => {
      enVuelo++;
      maxVuelo = Math.max(maxVuelo, enVuelo);
      await new Promise(r => setTimeout(r, 20));
      enVuelo--;
      return "res";
    };

    const cola = new ColaSubtitulos(traducir);
    cola.alFragmento({ id: 1, texto: "Uno", final: true, t: 10 });
    cola.alFragmento({ id: 2, texto: "Dos", final: true, t: 20 });
    cola.alFragmento({ id: 3, texto: "Tres", final: true, t: 30 });

    await cola.alTerminar();
    expect(maxVuelo).toBeLessThanOrEqual(2);
  });

  it("un error deja estado error y traducido null sin romper la cola", async () => {
    const traducir = async (t: string) => {
      if (t === "Falla") throw new Error("fail");
      return "Ok";
    };

    const cola = new ColaSubtitulos(traducir);
    cola.alFragmento({ id: 1, texto: "Falla", final: true, t: 10 });
    cola.alFragmento({ id: 2, texto: "Bien", final: true, t: 20 });

    await cola.alTerminar();
    const vis = cola.visibles();
    expect(vis.find(s => s.id === 1)?.estado).toBe("error");
    expect(vis.find(s => s.id === 1)?.traducido).toBeNull();
    expect(vis.find(s => s.id === 2)?.estado).toBe("listo");
    expect(vis.find(s => s.id === 2)?.traducido).toBe("Ok");
  });
});
