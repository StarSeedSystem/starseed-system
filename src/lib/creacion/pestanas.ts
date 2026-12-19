"use client";

/**
 * pestanas — Pestañas configurables del Centro de Creación.
 * Módulo puro: sin red, sin node:*, solo localStorage y tipos.
 * Clave sincronizada: starseed.creacion.pestanas.v1 (viaja con la cuenta).
 */

export type TipoCuenta = "persona" | "pagina" | "nodo-publico";
export type TipoNodo = "persona" | "pagina" | "publico";
export type OrigenPestana = "os" | "cuenta" | "biblioteca" | "nodo-publico";

export interface PestanaCreacion {
  readonly id: string;
  readonly nombre: string;
  readonly icono: string;
  readonly area: string;
  readonly ruta: string;
  readonly visible: boolean;
  readonly orden: number;
  readonly origen: OrigenPestana;
  readonly esPersonalizada: boolean;
  readonly visibilidad?: "privada" | "publica" | "malla";
}

export interface AlmacenPestanasCreacion {
  getItem(clave: string): string | null;
  setItem(clave: string, valor: string): void;
  removeItem(clave: string): void;
}

export type ResultadoPestana = { ok: true } | { ok: false; motivo: string };

export const CLAVE_PESTANAS_CREACION = "starseed.creacion.pestanas.v1";
export const EVENTO_CAMBIO_PESTANAS = "starseed:creacion:pestanas";

const ORIGENES_VALIDOS: readonly OrigenPestana[] = ["os", "cuenta", "biblioteca", "nodo-publico"];
const TIPOS_CUENTA_VALIDOS: readonly TipoCuenta[] = ["persona", "pagina", "nodo-publico"];
const TIPOS_NODO_VALIDOS: readonly TipoNodo[] = ["persona", "pagina", "publico"];

function almacenNavegador(): AlmacenPestanasCreacion | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function emitirEventoCambio(): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new Event(EVENTO_CAMBIO_PESTANAS));
  } catch {
    /* noop */
  }
}

export function tipoCuentaValido(t: string): t is TipoCuenta {
  return TIPOS_CUENTA_VALIDOS.includes(t as TipoCuenta);
}

export function tipoNodoValido(t: string): t is TipoNodo {
  return TIPOS_NODO_VALIDOS.includes(t as TipoNodo);
}

export function esPestanaValida(p: unknown): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  const x = p as Partial<PestanaCreacion> | null;

  if (!x || typeof x !== "object") return mal("La pestaña debe ser un objeto");
  if (typeof x.id !== "string" || !x.id.trim()) return mal("La pestaña necesita un id");
  if (x.id.startsWith("fabrica-")) return mal("Una pestaña propia no puede usar un id reservado de fábrica");
  if (typeof x.nombre !== "string" || !x.nombre.trim()) return mal("La pestaña necesita un nombre");
  if (typeof x.icono !== "string" || !x.icono.trim()) return mal("La pestaña necesita un icono");
  if (typeof x.area !== "string" || !x.area.trim()) return mal("La pestaña necesita un área");
  if (typeof x.ruta !== "string" || !x.ruta.trim()) return mal("La pestaña necesita una ruta");
  if (typeof x.origen !== "string" || !ORIGENES_VALIDOS.includes(x.origen as OrigenPestana)) {
    return mal(`Origen inválido: ${String(x.origen)}. Válidos: ${ORIGENES_VALIDOS.join(", ")}`);
  }
  if (typeof x.visible !== "boolean") return mal("La pestaña necesita el campo visible (boolean)");
  if (typeof x.orden !== "number" || !Number.isFinite(x.orden) || x.orden < 0) {
    return mal("La pestaña necesita un orden válido (número >= 0)");
  }
  if (typeof x.esPersonalizada !== "boolean") return mal("La pestaña necesita el campo esPersonalizada (boolean)");

  return { ok: true };
}

function pestanasDefectoBase(): PestanaCreacion[] {
  return [
    { id: "lienzo", nombre: "Lienzo Universal", icono: "Sparkles", area: "lienzo", ruta: "/crear?area=lienzo", visible: true, orden: 0, origen: "os", esPersonalizada: false },
    { id: "editor", nombre: "Editor Universal", icono: "Pencil", area: "editor", ruta: "/crear?area=editor", visible: true, orden: 1, origen: "os", esPersonalizada: false },
    { id: "creadores", nombre: "Creadores", icono: "Users", area: "entidades", ruta: "/crear?area=entidades", visible: true, orden: 2, origen: "os", esPersonalizada: false },
    { id: "fragua", nombre: "Fragua de Widgets", icono: "Hammer", area: "fragua", ruta: "/crear?area=fragua", visible: true, orden: 3, origen: "os", esPersonalizada: false },
    { id: "pizarras", nombre: "Pizarras", icono: "Presentation", area: "pizarras", ruta: "/crear?area=pizarras", visible: true, orden: 4, origen: "os", esPersonalizada: false },
    { id: "publicar", nombre: "Publicación", icono: "Send", area: "publicar", ruta: "/crear?area=publicar", visible: true, orden: 5, origen: "os", esPersonalizada: false },
    { id: "estudio", nombre: "Estudio de Diseño", icono: "Palette", area: "estudio", ruta: "/estudio", visible: true, orden: 6, origen: "os", esPersonalizada: false },
    { id: "escena", nombre: "Escenas 3D", icono: "Box", area: "escena", ruta: "/escena", visible: true, orden: 7, origen: "os", esPersonalizada: false },
    { id: "documentos", nombre: "Documentos", icono: "FileText", area: "documento", ruta: "/documento/nuevo", visible: true, orden: 8, origen: "os", esPersonalizada: false },
    { id: "tablas", nombre: "Tablas de Datos", icono: "Table", area: "tabla", ruta: "/tabla", visible: true, orden: 9, origen: "os", esPersonalizada: false },
    { id: "convertir", nombre: "Convertidor", icono: "RefreshCw", area: "convertir", ruta: "/convertir", visible: true, orden: 10, origen: "os", esPersonalizada: false },
    { id: "disenos", nombre: "Diseños", icono: "Layout", area: "disenos", ruta: "/crear?area=disenos", visible: true, orden: 11, origen: "os", esPersonalizada: false },
    { id: "proyectos", nombre: "Proyectos", icono: "FolderKanban", area: "proyectos", ruta: "/crear?area=proyectos", visible: true, orden: 12, origen: "os", esPersonalizada: false },
  ];
}

export function pestanasPorDefecto(): PestanaCreacion[] {
  return pestanasDefectoBase();
}

function pestanasPorTipoCuentaBase(tipo: TipoCuenta): PestanaCreacion[] {
  switch (tipo) {
    case "persona": return [
      { id: "cuenta-mis-proyectos", nombre: "Mis Proyectos", icono: "FolderKanban", area: "proyectos", ruta: "/crear?area=proyectos&mis=1", visible: true, orden: 0, origen: "cuenta", esPersonalizada: false },
      { id: "cuenta-favoritos", nombre: "Favoritos", icono: "Heart", area: "favoritos", ruta: "/crear?area=favoritos", visible: true, orden: 1, origen: "cuenta", esPersonalizada: false },
    ];
    case "pagina": return [
      { id: "pagina-gestion", nombre: "Gestión de Página", icono: "Settings", area: "pagina", ruta: "/pagina/gestion", visible: true, orden: 0, origen: "cuenta", esPersonalizada: false },
      { id: "pagina-analitica", nombre: "Analítica", icono: "BarChart", area: "pagina", ruta: "/pagina/analitica", visible: true, orden: 1, origen: "cuenta", esPersonalizada: false },
    ];
    case "nodo-publico": return [
      { id: "nodo-herramientas-publicas", nombre: "Herramientas Públicas", icono: "Globe", area: "publico", ruta: "/crear?area=publico", visible: true, orden: 0, origen: "nodo-publico", esPersonalizada: false },
      { id: "nodo-directorio", nombre: "Directorio del Nodo", icono: "BookOpen", area: "publico", ruta: "/nodo/directorio", visible: true, orden: 1, origen: "nodo-publico", esPersonalizada: false },
    ];
    default: return [];
  }
}

export function pestanasPorTipoCuenta(tipo: TipoCuenta): PestanaCreacion[] {
  if (!tipoCuentaValido(tipo)) return [];
  return pestanasPorTipoCuentaBase(tipo);
}

function pestanasPorTipoNodoBase(tipo: TipoNodo): PestanaCreacion[] {
  switch (tipo) {
    case "persona": return [
      { id: "nodo-perfil", nombre: "Mi Perfil", icono: "User", area: "perfil", ruta: "/perfil", visible: true, orden: 0, origen: "nodo-publico", esPersonalizada: false },
    ];
    case "pagina": return [
      { id: "nodo-pagina", nombre: "Página del Nodo", icono: "FileText", area: "pagina", ruta: "/pagina", visible: true, orden: 0, origen: "nodo-publico", esPersonalizada: false },
    ];
    case "publico": return [
      { id: "nodo-publico-herramientas", nombre: "Herramientas del Nodo", icono: "Tool", area: "publico", ruta: "/nodo/herramientas", visible: true, orden: 0, origen: "nodo-publico", esPersonalizada: false },
      { id: "nodo-publico-recursos", nombre: "Recursos Compartidos", icono: "Share2", area: "publico", ruta: "/nodo/recursos", visible: true, orden: 1, origen: "nodo-publico", esPersonalizada: false, visibilidad: "publica" as any },
    ];
    default: return [];
  }
}

export function pestanasPorTipoNodo(tipo: TipoNodo): PestanaCreacion[] {
  if (!tipoNodoValido(tipo)) return [];
  return pestanasPorTipoNodoBase(tipo);
}

function leerPropios(almacen: AlmacenPestanasCreacion | null): PestanaCreacion[] {
  if (!almacen) return [];
  try {
    const bruto = JSON.parse(almacen.getItem(CLAVE_PESTANAS_CREACION) ?? "[]") as unknown;
    if (!Array.isArray(bruto)) return [];
    return bruto.filter((p): p is PestanaCreacion => esPestanaValida(p).ok);
  } catch {
    return [];
  }
}

export function leerPestanas(almacen?: AlmacenPestanasCreacion): PestanaCreacion[] {
  const al = almacen ?? almacenNavegador();
  const propias = leerPropios(al);
  return [...propias].sort((a, b) => a.orden - b.orden);
}

export function guardarPestanas(pestanas: PestanaCreacion[], almacen?: AlmacenPestanasCreacion): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });

  for (const p of pestanas) {
    const validacion = esPestanaValida(p);
    if (!validacion.ok) return validacion;
  }

  const ids = new Set<string>();
  for (const p of pestanas) {
    if (ids.has(p.id)) return mal(`Id duplicado: ${p.id}`);
    ids.add(p.id);
  }

  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(pestanas));
  emitirEventoCambio();
  return { ok: true };
}

export function agregarPestana(
  pestana: Omit<PestanaCreacion, "visible" | "orden"> & { visible?: boolean; orden?: number },
  almacen?: AlmacenPestanasCreacion
): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  const existentes = leerPropios(al);
  if (existentes.some((p) => p.id === pestana.id)) return mal(`Ya existe una pestaña con id ${pestana.id}`);

  const nueva: PestanaCreacion = {
    ...pestana,
    visible: pestana.visible ?? true,
    orden: pestana.orden ?? existentes.length,
    esPersonalizada: true,
    origen: pestana.origen ?? "cuenta",
  };

  const validacion = esPestanaValida(nueva);
  if (!validacion.ok) return validacion;

  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify([...existentes, nueva]));
  emitirEventoCambio();
  return { ok: true };
}

export function quitarPestana(id: string, almacen?: AlmacenPestanasCreacion): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  if (!id.trim()) return mal("El id no puede estar vacío");

  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  const propias = leerPropios(al);
  const indice = propias.findIndex((p) => p.id === id);
  if (indice === -1) return mal("No hay ninguna pestaña propia con ese id");

  const objetivo = propias[indice];
  if (objetivo.origen === "os") return mal("No se puede quitar una pestaña de fábrica");

  const restantes = propias.filter((p) => p.id !== id);
  const reordenadas = restantes.map((p, i) => ({ ...p, orden: i }));
  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(reordenadas));
  emitirEventoCambio();
  return { ok: true };
}

export function reordenarPestanas(nuevoOrdenIds: string[], almacen?: AlmacenPestanasCreacion): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  const propias = leerPropios(al);
  if (nuevoOrdenIds.length !== propias.length) return mal("El nuevo orden debe incluir exactamente las mismas pestañas");
  if (new Set(nuevoOrdenIds).size !== nuevoOrdenIds.length) return mal("El nuevo orden contiene ids duplicados");

  const mapa = new Map(propias.map((p) => [p.id, p]));
  const reordenadas: PestanaCreacion[] = [];
  for (let i = 0; i < nuevoOrdenIds.length; i++) {
    const id = nuevoOrdenIds[i];
    const p = mapa.get(id);
    if (!p) return mal(`Id no encontrado en el nuevo orden: ${id}`);
    reordenadas.push({ ...p, orden: i });
  }

  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(reordenadas));
  emitirEventoCambio();
  return { ok: true };
}

export function renombrarPestana(id: string, nuevoNombre: string, almacen?: AlmacenPestanasCreacion): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  if (!nuevoNombre.trim()) return mal("El nombre no puede estar vacío");

  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  const propias = leerPropios(al);
  const indice = propias.findIndex((p) => p.id === id);
  if (indice === -1) return mal("No hay ninguna pestaña con ese id");

  const actualizada = { ...propias[indice], nombre: nuevoNombre.trim() };
  const validacion = esPestanaValida(actualizada);
  if (!validacion.ok) return validacion;

  const nuevas = [...propias];
  nuevas[indice] = actualizada;
  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(nuevas));
  emitirEventoCambio();
  return { ok: true };
}

export function ocultarPestana(id: string, almacen?: AlmacenPestanasCreacion): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  const propias = leerPropios(al);
  const indice = propias.findIndex((p) => p.id === id);
  if (indice === -1) return mal("No hay ninguna pestaña con ese id");

  const actualizada = { ...propias[indice], visible: false };
  const nuevas = [...propias];
  nuevas[indice] = actualizada;
  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(nuevas));
  emitirEventoCambio();
  return { ok: true };
}

export function mostrarPestana(id: string, almacen?: AlmacenPestanasCreacion): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  const propias = leerPropios(al);
  const indice = propias.findIndex((p) => p.id === id);
  if (indice === -1) return mal("No hay ninguna pestaña con ese id");

  const actualizada = { ...propias[indice], visible: true };
  const nuevas = [...propias];
  nuevas[indice] = actualizada;
  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(nuevas));
  emitirEventoCambio();
  return { ok: true };
}

export function restaurarPorDefecto(almacen?: AlmacenPestanasCreacion): ResultadoPestana {
  const mal = (motivo: string): ResultadoPestana => ({ ok: false, motivo });
  const al = almacen ?? almacenNavegador();
  if (!al) return mal("No hay almacenamiento disponible para las pestañas");

  const defecto = pestanasPorDefecto();
  al.setItem(CLAVE_PESTANAS_CREACION, JSON.stringify(defecto));
  emitirEventoCambio();
  return { ok: true };
}

export interface ContextoPestanasCuenta {
  tipoCuenta: TipoCuenta;
  tipoNodo?: TipoNodo;
  almacen?: AlmacenPestanasCreacion;
}

export function obtenerPestanasParaCuenta(contexto: ContextoPestanasCuenta): PestanaCreacion[] {
  const { tipoCuenta, tipoNodo, almacen } = contexto;
  const al = almacen ?? almacenNavegador();
  const guardadas = leerPropios(al);

  const defecto = pestanasPorDefecto();
  const porCuenta = tipoCuentaValido(tipoCuenta) ? pestanasPorTipoCuenta(tipoCuenta) : [];
  const porNodo = tipoNodo && tipoNodoValido(tipoNodo) ? pestanasPorTipoNodo(tipoNodo) : [];

  const mapa = new Map<string, PestanaCreacion>();

  for (const p of defecto) mapa.set(p.id, p);
  for (const p of porCuenta) mapa.set(p.id, p);
  for (const p of porNodo) mapa.set(p.id, p);
  for (const p of guardadas) mapa.set(p.id, p);

  const todas = Array.from(mapa.values());
  const visibles = todas.filter((p) => p.visible);
  return visibles.sort((a, b) => a.orden - b.orden);
}