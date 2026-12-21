import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  CLAVE_PESTANAS_CREACION,
  EVENTO_CAMBIO_PESTANAS,
  tipoCuentaValido,
  tipoNodoValido,
  esPestanaValida,
  pestanasPorDefecto,
  pestanasPorTipoCuenta,
  pestanasPorTipoNodo,
  leerPestanas,
  guardarPestanas,
  agregarPestana,
  quitarPestana,
  reordenarPestanas,
  renombrarPestana,
  ocultarPestana,
  mostrarPestana,
  restaurarPorDefecto,
  obtenerPestanasParaCuenta,
  type PestanaCreacion,
  type TipoCuenta,
  type TipoNodo,
  type AlmacenPestanasCreacion,
} from "../pestanas";

function crearAlmacenMemoria(): AlmacenPestanasCreacion {
  const mapa = new Map<string, string>();
  return {
    getItem: (clave: string) => mapa.get(clave) ?? null,
    setItem: (clave: string, valor: string) => { mapa.set(clave, valor); },
    removeItem: (clave: string) => { mapa.delete(clave); },
  };
}

const pestanaBase: PestanaCreacion = {
  id: "mi-pestana",
  nombre: "Mi Pestaña",
  icono: "Sparkles",
  area: "personal",
  ruta: "/crear?area=personal",
  visible: true,
  orden: 0,
  origen: "cuenta",
  esPersonalizada: true,
};

/** Los ids de las pestañas por defecto, en el orden exacto del contrato 1218 §4.1. */
const IDS_DEFECTO_CONTRATO: readonly string[] = [
  "lienzo", "editor", "creadores", "fragua", "pizarras", "publicar",
  "estudio", "escena", "documentos", "tablas", "convertir", "disenos", "proyectos",
];

describe("pestanas — pestañas configurables del Centro de Creación", () => {
  let almacen: AlmacenPestanasCreacion;

  beforeEach(() => {
    almacen = crearAlmacenMemoria();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe("CLAVE_PESTANAS_CREACION y EVENTO_CAMBIO_PESTANAS", () => {
    it("usa la clave sincronizada correcta", () => {
      expect(CLAVE_PESTANAS_CREACION).toBe("starseed.creacion.pestanas.v1");
    });

    it("define el evento de cambio correcto", () => {
      expect(EVENTO_CAMBIO_PESTANAS).toBe("starseed:creacion:pestanas");
    });
  });

  describe("tipoCuentaValido", () => {
    it("acepta tipos de cuenta válidos", () => {
      expect(tipoCuentaValido("persona")).toBe(true);
      expect(tipoCuentaValido("pagina")).toBe(true);
      expect(tipoCuentaValido("nodo-publico")).toBe(true);
    });

    it("rechaza tipos de cuenta inválidos", () => {
      expect(tipoCuentaValido("otro")).toBe(false);
      expect(tipoCuentaValido("")).toBe(false);
    });
  });

  describe("tipoNodoValido", () => {
    it("acepta tipos de nodo válidos", () => {
      expect(tipoNodoValido("persona")).toBe(true);
      expect(tipoNodoValido("pagina")).toBe(true);
      expect(tipoNodoValido("publico")).toBe(true);
    });

    it("rechaza tipos de nodo inválidos", () => {
      expect(tipoNodoValido("otro")).toBe(false);
      expect(tipoNodoValido("")).toBe(false);
    });
  });

  describe("esPestanaValida", () => {
    it("valida una pestaña completa correcta", () => {
      const res = esPestanaValida(pestanaBase);
      expect(res.ok).toBe(true);
    });

    it("rechaza pestaña sin id", () => {
      const invalida = { ...pestanaBase, id: "" };
      const res = esPestanaValida(invalida);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("id");
    });

    it("rechaza pestaña sin nombre", () => {
      const invalida = { ...pestanaBase, nombre: "" };
      const res = esPestanaValida(invalida);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("nombre");
    });

    it("rechaza pestaña sin icono", () => {
      const invalida = { ...pestanaBase, icono: "" };
      const res = esPestanaValida(invalida);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("icono");
    });

    it("rechaza pestaña sin área", () => {
      const invalida = { ...pestanaBase, area: "" };
      const res = esPestanaValida(invalida);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("área");
    });

    it("rechaza pestaña sin ruta", () => {
      const invalida = { ...pestanaBase, ruta: "" };
      const res = esPestanaValida(invalida);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("ruta");
    });

    it("rechaza origen inválido", () => {
      const invalida = { ...pestanaBase, origen: "invalido" };
      const res = esPestanaValida(invalida);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("Origen");
    });

    it("rechaza una pestaña propia con id reservado de fábrica", () => {
      const reservada = { ...pestanaBase, id: "fabrica-lienzo" };
      const res = esPestanaValida(reservada);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("reservado");
    });

    it("rechaza un orden negativo", () => {
      const res = esPestanaValida({ ...pestanaBase, orden: -1 });
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("orden");
    });
  });

  describe("pestanasPorDefecto", () => {
    it("devuelve la lista de pestañas por defecto del contrato", () => {
      const lista = pestanasPorDefecto();
      expect(lista.length).toBeGreaterThan(0);

      const ids = lista.map((p) => p.id);
      expect(ids).toContain("lienzo");
      expect(ids).toContain("editor");
      expect(ids).toContain("creadores");
      expect(ids).toContain("fragua");
      expect(ids).toContain("pizarras");
      expect(ids).toContain("publicar");
      expect(ids).toContain("estudio");
      expect(ids).toContain("escena");
      expect(ids).toContain("documentos");
      expect(ids).toContain("tablas");
      expect(ids).toContain("convertir");
      expect(ids).toContain("disenos");
      expect(ids).toContain("proyectos");
    });

    it("todas las pestañas por defecto tienen origen 'os' y no son personalizadas", () => {
      const lista = pestanasPorDefecto();
      for (const p of lista) {
        expect(p.origen).toBe("os");
        expect(p.esPersonalizada).toBe(false);
        expect(p.visible).toBe(true);
        expect(typeof p.orden).toBe("number");
      }
    });

    it("las pestañas por defecto tienen orden secuencial", () => {
      const lista = pestanasPorDefecto();
      for (let i = 0; i < lista.length; i++) {
        expect(lista[i].orden).toBe(i);
      }
    });

    it("la lista por defecto es exactamente la del contrato 1218 §4.1, ni una más ni una menos", () => {
      expect(pestanasPorDefecto().map((p) => p.id)).toEqual([...IDS_DEFECTO_CONTRATO]);
    });
  });

  describe("pestanasPorTipoCuenta", () => {
    it("devuelve pestañas específicas para 'persona'", () => {
      const lista = pestanasPorTipoCuenta("persona");
      expect(lista.length).toBeGreaterThan(0);
      for (const p of lista) {
        expect(p.origen).toBe("cuenta");
      }
    });

    it("devuelve pestañas específicas para 'pagina'", () => {
      const lista = pestanasPorTipoCuenta("pagina");
      expect(lista.length).toBeGreaterThan(0);
    });

    it("devuelve pestañas específicas para 'nodo-publico'", () => {
      const lista = pestanasPorTipoCuenta("nodo-publico");
      expect(lista.length).toBeGreaterThan(0);
    });

    it("persona trae por defecto Mis Proyectos y Favoritos", () => {
      expect(pestanasPorTipoCuenta("persona").map((p) => p.id)).toEqual([
        "cuenta-mis-proyectos", "cuenta-favoritos",
      ]);
    });

    it("página trae por defecto Gestión de Página y Analítica", () => {
      expect(pestanasPorTipoCuenta("pagina").map((p) => p.id)).toEqual([
        "pagina-gestion", "pagina-analitica",
      ]);
    });

    it("nodo público trae por defecto Herramientas Públicas y Directorio del Nodo", () => {
      expect(pestanasPorTipoCuenta("nodo-publico").map((p) => p.id)).toEqual([
        "nodo-herramientas-publicas", "nodo-directorio",
      ]);
    });

    it("devuelve array vacío para tipo desconocido", () => {
      const lista = pestanasPorTipoCuenta("desconocido" as TipoCuenta);
      expect(lista).toEqual([]);
    });
  });

  describe("pestanasPorTipoNodo", () => {
    it("devuelve pestañas específicas para nodo 'persona'", () => {
      const lista = pestanasPorTipoNodo("persona");
      expect(lista.length).toBeGreaterThan(0);
    });

    it("devuelve pestañas específicas para nodo 'pagina'", () => {
      const lista = pestanasPorTipoNodo("pagina");
      expect(lista.length).toBeGreaterThan(0);
    });

    it("devuelve pestañas específicas para nodo 'publico'", () => {
      const lista = pestanasPorTipoNodo("publico");
      expect(lista.length).toBeGreaterThan(0);
      // Nodos públicos traen herramientas públicas
      const tienePublicas = lista.some((p) => p.visibilidad === "publica");
      expect(tienePublicas).toBe(true);
    });

    it("nodo persona trae por defecto Mi Perfil", () => {
      expect(pestanasPorTipoNodo("persona").map((p) => p.id)).toEqual(["nodo-perfil"]);
    });

    it("nodo página trae por defecto Página del Nodo", () => {
      expect(pestanasPorTipoNodo("pagina").map((p) => p.id)).toEqual(["nodo-pagina"]);
    });

    it("nodo público trae por defecto Herramientas del Nodo y Recursos Compartidos", () => {
      expect(pestanasPorTipoNodo("publico").map((p) => p.id)).toEqual([
        "nodo-publico-herramientas", "nodo-publico-recursos",
      ]);
    });

    it("devuelve array vacío para tipo desconocido", () => {
      const lista = pestanasPorTipoNodo("desconocido" as TipoNodo);
      expect(lista).toEqual([]);
    });
  });

  describe("leerPestanas", () => {
    it("devuelve array vacío cuando no hay pestañas guardadas", () => {
      const lista = leerPestanas(almacen);
      expect(lista).toEqual([]);
    });

    it("devuelve las pestañas guardadas", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([pestanaBase]));
      const lista = leerPestanas(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].id).toBe(pestanaBase.id);
      expect(lista[0].nombre).toBe(pestanaBase.nombre);
    });

    it("ignora entradas corruptas en el almacenamiento", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([pestanaBase, "no-es-objeto", null]));
      const lista = leerPestanas(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].id).toBe(pestanaBase.id);
    });

    it("devuelve array vacío si el almacenamiento no está disponible", () => {
      const lista = leerPestanas(null as unknown as AlmacenPestanasCreacion);
      expect(lista).toEqual([]);
    });

    it("ordena las pestañas por su campo orden", () => {
      const desordenadas = [
        { ...pestanaBase, id: "b", orden: 2 },
        { ...pestanaBase, id: "a", orden: 0 },
        { ...pestanaBase, id: "c", orden: 1 },
      ];
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(desordenadas));
      const lista = leerPestanas(almacen);
      expect(lista.map((p) => p.id)).toEqual(["a", "c", "b"]);
    });
  });

  describe("guardarPestanas", () => {
    it("guarda una lista de pestañas correctamente", () => {
      const lista = [pestanaBase, { ...pestanaBase, id: "otra", nombre: "Otra", orden: 1 }];
      const res = guardarPestanas(lista, almacen);
      expect(res.ok).toBe(true);

      const leidas = leerPestanas(almacen);
      expect(leidas).toHaveLength(2);
    });

    it("rechaza si alguna pestaña es inválida", () => {
      const invalida = { ...pestanaBase, id: "" };
      const res = guardarPestanas([invalida], almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("id");
    });

    it("rechaza si hay ids duplicados", () => {
      const lista = [pestanaBase, { ...pestanaBase, nombre: "Otra" }];
      const res = guardarPestanas(lista, almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("duplicado");
    });

    it("rechaza si no hay almacenamiento disponible", () => {
      const res = guardarPestanas([pestanaBase], null as unknown as AlmacenPestanasCreacion);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("almacenamiento");
    });

    it("escribe en la clave sincronizada starseed.creacion.pestanas.v1", () => {
      const res = guardarPestanas([pestanaBase], almacen);
      expect(res.ok).toBe(true);
      const bruto = JSON.parse(almacen.getItem(CLAVE_PESTANAS_CREACION) ?? "[]") as unknown;
      expect(Array.isArray(bruto)).toBe(true);
      expect(bruto as unknown[]).toHaveLength(1);
    });

    it("emite evento de cambio en el navegador real", () => {
      if (typeof window === "undefined") return;
      const dispatchSpy = vi.spyOn(window, "dispatchEvent");
      guardarPestanas([pestanaBase], almacen);
      expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: EVENTO_CAMBIO_PESTANAS }));
      dispatchSpy.mockRestore();
    });
  });

  describe("agregarPestana", () => {
    it("agrega una pestaña personalizada nueva", () => {
      const res = agregarPestana({
        id: "nueva",
        nombre: "Nueva Pestaña",
        icono: "Star",
        area: "personal",
        ruta: "/crear?area=nueva",
        origen: "cuenta",
        esPersonalizada: true,
      }, almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      expect(lista.some((p) => p.id === "nueva")).toBe(true);
      const nueva = lista.find((p) => p.id === "nueva")!;
      expect(nueva.esPersonalizada).toBe(true);
      expect(nueva.origen).toBe("cuenta");
    });

    it("asigna orden automáticamente al final", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "a", orden: 0 },
        { ...pestanaBase, id: "b", orden: 1 },
      ]));
      const res = agregarPestana({
        id: "c",
        nombre: "C",
        icono: "Star",
        area: "personal",
        ruta: "/c",
        origen: "cuenta",
        esPersonalizada: true,
      }, almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      const c = lista.find((p) => p.id === "c")!;
      expect(c.orden).toBe(2);
    });

    it("rechaza agregar pestaña con id que ya existe", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([pestanaBase]));
      const res = agregarPestana(pestanaBase, almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("existe");
    });

    it("rechaza pestaña inválida", () => {
      const invalida = { ...pestanaBase, id: "" };
      const res = agregarPestana(invalida, almacen);
      expect(res.ok).toBe(false);
    });
  });

  describe("quitarPestana", () => {
    it("quita una pestaña personalizada existente", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "a", orden: 0 },
        { ...pestanaBase, id: "b", orden: 1, esPersonalizada: true },
      ]));
      const res = quitarPestana("b", almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].id).toBe("a");
    });

    it("reordena las pestañas restantes secuencialmente", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "a", orden: 0 },
        { ...pestanaBase, id: "b", orden: 1 },
        { ...pestanaBase, id: "c", orden: 2 },
      ]));
      quitarPestana("b", almacen);

      const lista = leerPestanas(almacen);
      expect(lista.map((p) => p.orden)).toEqual([0, 1]);
    });

    it("rechaza quitar pestaña de fábrica (origen 'os')", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "lienzo", origen: "os", esPersonalizada: false, orden: 0 },
      ]));
      const res = quitarPestana("lienzo", almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("fábrica");
    });

    it("rechaza quitar pestaña inexistente", () => {
      const res = quitarPestana("no-existe", almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("pestaña propia");
    });
  });

  describe("reordenarPestanas", () => {
    it("reordena las pestañas según el nuevo orden de ids", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "a", orden: 0 },
        { ...pestanaBase, id: "b", orden: 1 },
        { ...pestanaBase, id: "c", orden: 2 },
      ]));
      const res = reordenarPestanas(["c", "a", "b"], almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      expect(lista.map((p) => p.id)).toEqual(["c", "a", "b"]);
      expect(lista.map((p) => p.orden)).toEqual([0, 1, 2]);
    });

    it("rechaza si faltan ids o sobran ids", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "a", orden: 0 },
        { ...pestanaBase, id: "b", orden: 1 },
      ]));
      const res = reordenarPestanas(["a"], almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("mismas pestañas");
    });

    it("rechaza si hay ids duplicados en el nuevo orden", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "a", orden: 0 },
        { ...pestanaBase, id: "b", orden: 1 },
      ]));
      const res = reordenarPestanas(["a", "a"], almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("duplicado");
    });
  });

  describe("renombrarPestana", () => {
    it("renombra una pestaña existente", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([pestanaBase]));
      const res = renombrarPestana("mi-pestana", "Nuevo Nombre", almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      expect(lista[0].nombre).toBe("Nuevo Nombre");
    });

    it("rechaza renombrar pestaña inexistente", () => {
      const res = renombrarPestana("no-existe", "Nombre", almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("pestaña con ese id");
    });

    it("rechaza nombre vacío", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([pestanaBase]));
      const res = renombrarPestana("mi-pestana", "", almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.motivo).toContain("nombre");
    });
  });

  describe("ocultarPestana / mostrarPestana", () => {
    it("oculta una pestaña existente", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([pestanaBase]));
      const res = ocultarPestana("mi-pestana", almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      expect(lista[0].visible).toBe(false);
    });

    it("muestra una pestaña oculta", () => {
      const oculta = { ...pestanaBase, visible: false };
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([oculta]));
      const res = mostrarPestana("mi-pestana", almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      expect(lista[0].visible).toBe(true);
    });

    it("rechaza ocultar/mostrar pestaña inexistente", () => {
      expect(ocultarPestana("no-existe", almacen).ok).toBe(false);
      expect(mostrarPestana("no-existe", almacen).ok).toBe(false);
    });
  });

  describe("restaurarPorDefecto", () => {
    it("restaura las pestañas por defecto eliminando personalizadas", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "a", orden: 0, esPersonalizada: true },
        { ...pestanaBase, id: "b", orden: 1, esPersonalizada: true },
      ]));
      const res = restaurarPorDefecto(almacen);
      expect(res.ok).toBe(true);

      const lista = leerPestanas(almacen);
      expect(lista.length).toBeGreaterThan(0);
      for (const p of lista) {
        expect(p.esPersonalizada).toBe(false);
        expect(p.origen).toBe("os");
      }
    });

    it("emite evento de cambio", () => {
      if (typeof window === "undefined") return;
      const dispatchSpy = vi.spyOn(window, "dispatchEvent");
      restaurarPorDefecto(almacen);
      expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: EVENTO_CAMBIO_PESTANAS }));
      dispatchSpy.mockRestore();
    });

    it("tras restaurar, la lista guardada es exactamente la del contrato", () => {
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([
        { ...pestanaBase, id: "propia", orden: 0, esPersonalizada: true },
      ]));
      restaurarPorDefecto(almacen);
      expect(leerPestanas(almacen).map((p) => p.id)).toEqual([...IDS_DEFECTO_CONTRATO]);
    });
  });

  describe("obtenerPestanasParaCuenta", () => {
    it("combina pestañas por defecto, por tipo de cuenta y guardadas", () => {
      const personalizadas = [
        { ...pestanaBase, id: "personal-1", orden: 10, esPersonalizada: true },
      ];
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(personalizadas));

      const lista = obtenerPestanasParaCuenta({ tipoCuenta: "persona", almacen });
      expect(lista.length).toBeGreaterThan(pestanasPorDefecto().length);

      const ids = lista.map((p) => p.id);
      expect(ids).toContain("lienzo");
      expect(ids).toContain("personal-1");
    });

    it("filtra solo pestañas visibles", () => {
      const conOculta = [
        { ...pestanaBase, id: "visible", visible: true, orden: 0 },
        { ...pestanaBase, id: "oculta", visible: false, orden: 1 },
      ];
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(conOculta));

      const lista = obtenerPestanasParaCuenta({ tipoCuenta: "persona", almacen });
      const ids = lista.map((p) => p.id);
      expect(ids).toContain("visible");
      expect(ids).not.toContain("oculta");
    });

    it("ordena por orden: defecto → tipo cuenta → guardadas", () => {
      const personalizadas = [
        { ...pestanaBase, id: "z-personal", orden: 100, esPersonalizada: true },
      ];
      almacen.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(personalizadas));

      const lista = obtenerPestanasParaCuenta({ tipoCuenta: "persona", almacen });
      const defectoIds = pestanasPorDefecto().map((p) => p.id);
      const cuentaIds = pestanasPorTipoCuenta("persona").map((p) => p.id);

      let idxDefecto = 0;
      let idxCuenta = 0;
      let idxPersonal = 0;
      for (const p of lista) {
        if (defectoIds.includes(p.id)) idxDefecto++;
        else if (cuentaIds.includes(p.id)) idxCuenta++;
        else idxPersonal++;
      }
      expect(idxDefecto).toBe(defectoIds.length);
      expect(idxCuenta).toBe(cuentaIds.length);
      expect(idxPersonal).toBe(1);
    });

    it("incluye pestañas de tipo de nodo cuando se especifica", () => {
      const lista = obtenerPestanasParaCuenta({ tipoCuenta: "persona", tipoNodo: "publico", almacen });
      const nodoIds = pestanasPorTipoNodo("publico").map((p) => p.id);
      for (const id of nodoIds) {
        expect(lista.map((p) => p.id)).toContain(id);
      }
    });
  });
});