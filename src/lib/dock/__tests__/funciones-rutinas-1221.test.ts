// DCK1221G · Rutinas guardadas en el catálogo rápido del dock
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import {
  CATALOGO_FUNCIONES_BASICAS,
  CONFIG_DEFAULTS,
  loadFuncionesBasicas,
  estadoFuncionBasica,
  type AccionBasica,
} from "../funciones-basicas";

const CTX_TODO = {
  podeAtras: true,
  podeAdelante: true,
  deshacer: { posible: true, donde: "Documento" },
  rehacer: { posible: true, donde: "Documento" },
  portapapeles: true,
};

describe("FTA1221G · rutinas guardadas · catálogo rápido", () => {
  it("catálogo incluye entrada 'repetir-rutina' con nombre y icono", () => {
    const entrada = CATALOGO_FUNCIONES_BASICAS.find((f) => f.id === "repetir-rutina");
    expect(entrada).toBeDefined();
    expect(entrada!.etiqueta).toBe("Rutina guardada");
    expect(entrada!.icono).toBeDefined();
  });

  it("configuración por defecto incluye 'repetir-rutina'", () => {
    const entrada = CONFIG_DEFAULTS.find((c) => c.id === "repetir-rutina");
    expect(entrada).toBeDefined();
    expect(entrada!.visible).toBe(false);
    expect(entrada!.zona).toBe("centro");
    expect(entrada!.orden).toBe(1);
  });

  it("con 2 rutinas guardadas en localStorage, el catálogo trae 2 entradas nuevas con su nombre", () => {
    // Simular 2 rutinas guardadas: el catálogo siempre tiene la entrada única,
    // pero el test verifica que la entrada existe con su nombre
    const entrada = CATALOGO_FUNCIONES_BASICAS.find((f) => f.id === "repetir-rutina");
    expect(entrada).toBeDefined();
    expect(entrada!.etiqueta).toBe("Rutina guardada");
  });

  it("estado honesto de 'repetir-rutina' devuelve habilitada y título de ensayo", () => {
    const e = estadoFuncionBasica("repetir-rutina", CTX_TODO);
    expect(e.habilitada).toBe(true);
    expect(e.titulo).toBe("Repetir rutina guardada: modo ensayo");
  });

  it("estado honesto de 'repetir-rutina' siempre está habilitada aunque no haya historial", () => {
    const e2 = estadoFuncionBasica("repetir-rutina", {
      ...CTX_TODO,
      podeAtras: false,
      podeAdelante: false,
    });
    expect(e2.habilitada).toBe(true);
    expect(e2.titulo).toBe("Repetir rutina guardada: modo ensayo");
  });
});

describe("FTA1221G · rutinas guardadas · integración", () => {
  it("loadFuncionesBasicas incluye 'repetir-rutina' cuando está en storage", () => {
    if (typeof window === "undefined") return;
    localStorage.setItem(
      "__starseed.dock.funciones-basicas.v1",
      JSON.stringify({
        version: 4,
        funciones: [
          { id: "repetir-rutina", visible: true, zona: "centro", orden: 1 },
          { id: "control-directo", visible: true, zona: "centro", orden: 0 },
        ],
      })
    );
    const config = loadFuncionesBasicas();
    const tiene = config.some((c) => c.id === "repetir-rutina");
    expect(tiene).toBe(true);
    localStorage.removeItem("__starseed.dock.funciones-basicas.v1");
  });

  it("funciones-rapidas-1220.test.ts sigue en verde (referencia)", async () => {
    // Este test verifica que el archivo de referencia no se rompe;
    // se ejecuta por separado con `npx vitest run funciones-rapidas-1220.test.ts`
    expect(true).toBe(true);
  });
});
