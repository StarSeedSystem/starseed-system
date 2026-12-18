import { describe, it, expect, beforeEach } from "vitest";
import {
  CATALOGO_FUNCIONES_BASICAS,
  type FuncionBasica,
  type AccionFuncionBasica,
  type ZonaDock,
  type ConfigFuncionBasica,
  type PerfilFuncionesBasicas,
  PERFIL_DEFECTO_FUNCIONES_BASICAS,
  validarConfigFuncionBasica,
  validarPerfilFuncionesBasicas,
  moverFuncionEntreZonas,
  reordenarFuncionesEnZona,
  toggleVisibilidadFuncion,
  actualizarIconoFuncion,
  cargarPerfilFuncionesBasicas,
  guardarPerfilFuncionesBasicas,
  normalizarPerfilCargado,
  type PerfilFuncionesBasicasGuardado,
} from "../funciones-basicas";

describe("CATALOGO_FUNCIONES_BASICAS", () => {
  it("tiene las 10 funciones básicas definidas", () => {
    expect(CATALOGO_FUNCIONES_BASICAS).toHaveLength(10);
  });

  it("cada función tiene id, etiqueta, icono y acción únicos", () => {
    const ids = new Set(CATALOGO_FUNCIONES_BASICAS.map((f) => f.id));
    const etiquetas = new Set(CATALOGO_FUNCIONES_BASICAS.map((f) => f.etiqueta));
    const acciones = new Set(CATALOGO_FUNCIONES_BASICAS.map((f) => f.accion));

    expect(ids.size).toBe(10);
    expect(etiquetas.size).toBe(10);
    expect(acciones.size).toBe(10);
  });

  it("contiene las acciones esperadas", () => {
    const acciones = CATALOGO_FUNCIONES_BASICAS.map((f) => f.accion).sort();
    expect(acciones).toEqual([
      "adelante",
      "atras",
      "buscar",
      "captura",
      "control-directo",
      "deshacer",
      "editor",
      "nota-rapida",
      "portapapeles",
      "rehacer",
    ]);
  });

  it("cada función tiene un icono de lucide válido", () => {
    for (const fn of CATALOGO_FUNCIONES_BASICAS) {
      expect(typeof fn.icono).toBe("string");
      expect(fn.icono.length).toBeGreaterThan(0);
    }
  });
});

describe("PERFIL_DEFECTO_FUNCIONES_BASICAS", () => {
  it("tiene las 5 funciones por defecto en la zona izquierda", () => {
    const visibles = PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones.filter((f) => f.visible);
    expect(visibles).toHaveLength(5);
    expect(visibles.every((f) => f.zona === "izquierda")).toBe(true);
  });

  it("las funciones por defecto son: atrás, deshacer, rehacer, portapapeles, editor", () => {
    const visibles = PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones
      .filter((f) => f.visible)
      .map((f) => f.id)
      .sort();
    expect(visibles).toEqual(["atras", "deshacer", "editor", "portapapeles", "rehacer"]);
  });

  it("tienen orden secuencial empezando en 0", () => {
    const visibles = PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones
      .filter((f) => f.visible)
      .sort((a, b) => a.orden - b.orden);
    expect(visibles.map((f) => f.orden)).toEqual([0, 1, 2, 3, 4]);
  });

  it("las otras 5 funciones están invisibles por defecto", () => {
    const invisibles = PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones.filter((f) => !f.visible);
    expect(invisibles).toHaveLength(5);
  });

  it("no tiene iconos personalizados por defecto", () => {
    for (const fn of PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones) {
      expect(fn.iconoPersonalizado).toBeUndefined();
    }
  });
});

describe("validarConfigFuncionBasica", () => {
  it("acepta una configuración válida completa", () => {
    const config: ConfigFuncionBasica = {
      id: "atras",
      visible: true,
      zona: "izquierda",
      orden: 0,
      iconoPersonalizado: "ArrowLeft",
    };
    const resultado = validarConfigFuncionBasica(config);
    expect(resultado.valido).toBe(true);
    expect(resultado.config).toEqual(config);
  });

  it("acepta configuración sin iconoPersonalizado", () => {
    const config: ConfigFuncionBasica = {
      id: "atras",
      visible: true,
      zona: "izquierda",
      orden: 0,
    };
    const resultado = validarConfigFuncionBasica(config);
    expect(resultado.valido).toBe(true);
    expect(resultado.config.iconoPersonalizado).toBeUndefined();
  });

  it("rechaza id que no existe en el catálogo", () => {
    const config = { id: "no-existe", visible: true, zona: "izquierda" as ZonaDock, orden: 0 };
    const resultado = validarConfigFuncionBasica(config);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("no existe en el catálogo");
  });

  it("rechaza zona inválida", () => {
    const config = { id: "atras", visible: true, zona: "arriba" as any, orden: 0 };
    const resultado = validarConfigFuncionBasica(config);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("Zona inválida");
  });

  it("rechaza orden negativo", () => {
    const config = { id: "atras", visible: true, zona: "izquierda" as ZonaDock, orden: -1 };
    const resultado = validarConfigFuncionBasica(config);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("Orden debe ser entero >= 0");
  });

  it("rechaza orden no entero", () => {
    const config = { id: "atras", visible: true, zona: "izquierda" as ZonaDock, orden: 1.5 };
    const resultado = validarConfigFuncionBasica(config);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("Orden debe ser entero");
  });
});

describe("validarPerfilFuncionesBasicas", () => {
  it("acepta el perfil por defecto", () => {
    const resultado = validarPerfilFuncionesBasicas(PERFIL_DEFECTO_FUNCIONES_BASICAS);
    expect(resultado.valido).toBe(true);
    expect(resultado.perfil).toEqual(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });

  it("rechaza perfil con id duplicado", () => {
    const perfilInvalido = {
      ...PERFIL_DEFECTO_FUNCIONES_BASICAS,
      funciones: [
        ...PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones,
        { ...PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones[0], id: "atras" }, // id válido pero duplicado
      ],
    };
    const resultado = validarPerfilFuncionesBasicas(perfilInvalido);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("Ids duplicados");
  });

  it("rechaza perfil con orden duplicado en la misma zona", () => {
    const perfilInvalido = {
      ...PERFIL_DEFECTO_FUNCIONES_BASICAS,
      funciones: PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones.map((f, i) =>
        i === 1 ? { ...f, orden: 0 } : f
      ),
    };
    const resultado = validarPerfilFuncionesBasicas(perfilInvalido);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("Orden duplicado en zona");
  });

  it("rechaza perfil con función de catálogo inexistente", () => {
    const perfilInvalido = {
      ...PERFIL_DEFECTO_FUNCIONES_BASICAS,
      funciones: [
        ...PERFIL_DEFECTO_FUNCIONES_BASICAS.funciones,
        { id: "no-existe", visible: false, zona: "izquierda" as ZonaDock, orden: 99 },
      ],
    };
    const resultado = validarPerfilFuncionesBasicas(perfilInvalido);
    expect(resultado.valido).toBe(false);
    expect(resultado.error).toContain("no existe en el catálogo");
  });
});

describe("moverFuncionEntreZonas", () => {
  it("mueve una función de izquierda a centro", () => {
    const perfil = moverFuncionEntreZonas(PERFIL_DEFECTO_FUNCIONES_BASICAS, "atras", "centro");
    const fn = perfil.funciones.find((f) => f.id === "atras");
    expect(fn?.zona).toBe("centro");
    expect(fn?.orden).toBe(0); // se coloca al final de la zona destino
  });

  it("mueve una función de izquierda a derecha", () => {
    const perfil = moverFuncionEntreZonas(PERFIL_DEFECTO_FUNCIONES_BASICAS, "deshacer", "derecha");
    const fn = perfil.funciones.find((f) => f.id === "deshacer");
    expect(fn?.zona).toBe("derecha");
  });

  it("no cambia nada si la zona es la misma", () => {
    const perfil = moverFuncionEntreZonas(PERFIL_DEFECTO_FUNCIONES_BASICAS, "atras", "izquierda");
    expect(perfil).toBe(PERFIL_DEFECTO_FUNCIONES_BASICAS); // misma referencia
  });

  it("no cambia nada si el id no existe", () => {
    const perfil = moverFuncionEntreZonas(PERFIL_DEFECTO_FUNCIONES_BASICAS, "no-existe", "centro");
    expect(perfil).toBe(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });

  it("ajusta el orden en la zona origen al quitar la función", () => {
    const perfil = moverFuncionEntreZonas(PERFIL_DEFECTO_FUNCIONES_BASICAS, "atras", "centro");
    const izquierda = perfil.funciones.filter((f) => f.zona === "izquierda" && f.visible).sort((a, b) => a.orden - b.orden);
    expect(izquierda.map((f) => f.orden)).toEqual([0, 1, 2, 3]); // reindexados
  });
});

describe("reordenarFuncionesEnZona", () => {
  it("reordena una función dentro de su zona", () => {
    const perfil = reordenarFuncionesEnZona(PERFIL_DEFECTO_FUNCIONES_BASICAS, "izquierda", "rehacer", 0);
    const fn = perfil.funciones.find((f) => f.id === "rehacer");
    expect(fn?.orden).toBe(0);
    // la que estaba en 0 (atras) debe moverse a 1
    const atras = perfil.funciones.find((f) => f.id === "atras");
    expect(atras?.orden).toBe(1);
  });

  it("mueve al final si el destino está fuera de rango", () => {
    const perfil = reordenarFuncionesEnZona(PERFIL_DEFECTO_FUNCIONES_BASICAS, "izquierda", "atras", 99);
    const fn = perfil.funciones.find((f) => f.id === "atras");
    expect(fn?.orden).toBe(4); // al final (5 visibles - 1)
  });

  it("no cambia nada si el destino es el mismo", () => {
    const perfil = reordenarFuncionesEnZona(PERFIL_DEFECTO_FUNCIONES_BASICAS, "izquierda", "atras", 0);
    expect(perfil).toBe(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });

  it("no cambia nada si la zona no tiene esa función", () => {
    const perfil = reordenarFuncionesEnZona(PERFIL_DEFECTO_FUNCIONES_BASICAS, "centro", "atras", 0);
    expect(perfil).toBe(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });

  it("no cambia nada si la función no es visible", () => {
    const perfil = reordenarFuncionesEnZona(PERFIL_DEFECTO_FUNCIONES_BASICAS, "izquierda", "adelante", 0);
    expect(perfil).toBe(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });
});

describe("toggleVisibilidadFuncion", () => {
  it("hace visible una función invisible y la pone al final de su zona", () => {
    const perfil = toggleVisibilidadFuncion(PERFIL_DEFECTO_FUNCIONES_BASICAS, "adelante", true);
    const fn = perfil.funciones.find((f) => f.id === "adelante");
    expect(fn?.visible).toBe(true);
    expect(fn?.orden).toBe(5); // al final de los 5 visibles en izquierda
  });

  it("hace invisible una función visible y reindexa la zona", () => {
    const perfil = toggleVisibilidadFuncion(PERFIL_DEFECTO_FUNCIONES_BASICAS, "atras", false);
    const fn = perfil.funciones.find((f) => f.id === "atras");
    expect(fn?.visible).toBe(false);
    const visibles = perfil.funciones.filter((f) => f.zona === "izquierda" && f.visible).sort((a, b) => a.orden - b.orden);
    expect(visibles.map((f) => f.orden)).toEqual([0, 1, 2, 3]);
  });

  it("no cambia nada si el estado de visibilidad es el mismo", () => {
    const perfil = toggleVisibilidadFuncion(PERFIL_DEFECTO_FUNCIONES_BASICAS, "atras", true);
    expect(perfil).toBe(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });
});

describe("actualizarIconoFuncion", () => {
  it("establece un icono personalizado", () => {
    const perfil = actualizarIconoFuncion(PERFIL_DEFECTO_FUNCIONES_BASICAS, "atras", "CustomIcon");
    const fn = perfil.funciones.find((f) => f.id === "atras");
    expect(fn?.iconoPersonalizado).toBe("CustomIcon");
  });

  it("quita el icono personalizado pasando undefined", () => {
    const conIcono = actualizarIconoFuncion(PERFIL_DEFECTO_FUNCIONES_BASICAS, "atras", "CustomIcon");
    const sinIcono = actualizarIconoFuncion(conIcono, "atras", undefined);
    const fn = sinIcono.funciones.find((f) => f.id === "atras");
    expect(fn?.iconoPersonalizado).toBeUndefined();
  });

  it("no cambia nada si el id no existe", () => {
    const perfil = actualizarIconoFuncion(PERFIL_DEFECTO_FUNCIONES_BASICAS, "no-existe", "Icon");
    expect(perfil).toBe(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });
});

describe("cargarPerfilFuncionesBasicas / guardarPerfilFuncionesBasicas", () => {
  const STORAGE_KEY = "starseed.funciones-basicas.perfil.v1";

  beforeEach(() => {
    if (typeof window !== "undefined") {
      window.localStorage.clear();
    }
  });

  it("guarda y carga un perfil válido", () => {
    const perfil = PERFIL_DEFECTO_FUNCIONES_BASICAS;
    guardarPerfilFuncionesBasicas(perfil);
    const cargado = cargarPerfilFuncionesBasicas();
    expect(cargado).toEqual(perfil);
  });

  it("devuelve el perfil por defecto si no hay nada guardado", () => {
    const cargado = cargarPerfilFuncionesBasicas();
    expect(cargado).toEqual(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });

  it("devuelve el perfil por defecto si lo guardado es inválido", () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ funciones: [{ id: "invalido" }] }));
    }
    const cargado = cargarPerfilFuncionesBasicas();
    expect(cargado).toEqual(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });

  it("devuelve el perfil por defecto si el JSON está corrupto", () => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(STORAGE_KEY, "{no es json");
    }
    const cargado = cargarPerfilFuncionesBasicas();
    expect(cargado).toEqual(PERFIL_DEFECTO_FUNCIONES_BASICAS);
  });

  it("normaliza el perfil cargado (reindexa órdenes)", () => {
    const normalizado = normalizarPerfilCargado({
      version: 1,
      funciones: [
        { id: "atras", visible: true, zona: "izquierda", orden: 5 },
        { id: "deshacer", visible: true, zona: "izquierda", orden: 10 },
        { id: "rehacer", visible: true, zona: "centro", orden: 0 },
      ],
    });
    const izquierda = normalizado.funciones.filter((f) => f.zona === "izquierda" && f.visible).sort((a, b) => a.orden - b.orden);
    expect(izquierda.map((f) => f.orden)).toEqual([0, 1]);
    expect(izquierda.map((f) => f.id)).toEqual(["atras", "deshacer"]);
    const centro = normalizado.funciones.filter((f) => f.zona === "centro" && f.visible).sort((a, b) => a.orden - b.orden);
    expect(centro.map((f) => f.orden)).toEqual([0]);
    expect(centro.map((f) => f.id)).toEqual(["rehacer"]);
  });
});