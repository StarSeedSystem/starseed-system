// src/lib/dock/funciones-basicas.ts
/**
 * FUNCIONES BÁSICAS DEL DOCK — catálogo y configuración por perfil (DCK1217A).
 * ═══════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin React, sin DOM): catálogo de funciones básicas, perfil por
 * usuario (qué se ve, en qué zona, orden, icono propio), carga/guardado con
 * validación (mismo patrón que loadDockConfig) y operaciones de mover/reordenar.
 */

export type AccionFuncionBasica =
  | "atras"
  | "adelante"
  | "deshacer"
  | "rehacer"
  | "portapapeles"
  | "editor"
  | "control-directo"
  | "captura"
  | "buscar"
  | "nota-rapida";

export type ZonaDock = "izquierda" | "centro" | "derecha";

export interface FuncionBasica {
  id: string;
  etiqueta: string;
  icono: string;
  accion: AccionFuncionBasica;
}

export const CATALOGO_FUNCIONES_BASICAS: FuncionBasica[] = [
  { id: "atras", etiqueta: "Atrás", icono: "ArrowLeft", accion: "atras" },
  { id: "adelante", etiqueta: "Adelante", icono: "ArrowRight", accion: "adelante" },
  { id: "deshacer", etiqueta: "Deshacer", icono: "RotateCcw", accion: "deshacer" },
  { id: "rehacer", etiqueta: "Rehacer", icono: "RotateCw", accion: "rehacer" },
  { id: "portapapeles", etiqueta: "Portapapeles", icono: "Clipboard", accion: "portapapeles" },
  { id: "editor", etiqueta: "Editar funciones", icono: "Pencil", accion: "editor" },
  { id: "control-directo", etiqueta: "Control directo", icono: "MousePointer", accion: "control-directo" },
  { id: "captura", etiqueta: "Captura", icono: "Camera", accion: "captura" },
  { id: "buscar", etiqueta: "Buscar", icono: "Search", accion: "buscar" },
  { id: "nota-rapida", etiqueta: "Nota rápida", icono: "FileText", accion: "nota-rapida" },
];

export interface ConfigFuncionBasica {
  id: string;
  visible: boolean;
  zona: ZonaDock;
  orden: number;
  iconoPersonalizado?: string;
}

export interface PerfilFuncionesBasicas {
  version: number;
  funciones: ConfigFuncionBasica[];
}

export const PERFIL_DEFECTO_FUNCIONES_BASICAS: PerfilFuncionesBasicas = {
  version: 1,
  funciones: [
    { id: "atras", visible: true, zona: "izquierda", orden: 0 },
    { id: "deshacer", visible: true, zona: "izquierda", orden: 1 },
    { id: "rehacer", visible: true, zona: "izquierda", orden: 2 },
    { id: "portapapeles", visible: true, zona: "izquierda", orden: 3 },
    { id: "editor", visible: true, zona: "izquierda", orden: 4 },
    { id: "adelante", visible: false, zona: "izquierda", orden: 0 },
    { id: "control-directo", visible: false, zona: "izquierda", orden: 0 },
    { id: "captura", visible: false, zona: "izquierda", orden: 0 },
    { id: "buscar", visible: false, zona: "izquierda", orden: 0 },
    { id: "nota-rapida", visible: false, zona: "izquierda", orden: 0 },
  ],
};

export interface ValidacionConfig {
  valido: boolean;
  config?: ConfigFuncionBasica;
  error?: string;
}

export interface ValidacionPerfil {
  valido: boolean;
  perfil?: PerfilFuncionesBasicas;
  error?: string;
}

const ZONAS_VALIDAS: ZonaDock[] = ["izquierda", "centro", "derecha"];
const CATALOGO_IDS = new Set(CATALOGO_FUNCIONES_BASICAS.map((f) => f.id));

function reindexarOrdenesZona(funciones: ConfigFuncionBasica[], zona: ZonaDock): ConfigFuncionBasica[] {
  const visibles = funciones
    .filter((f) => f.zona === zona && f.visible)
    .sort((a, b) => a.orden - b.orden);
  let orden = 0;
  return funciones.map((f) => {
    if (f.zona === zona && f.visible) {
      return { ...f, orden: orden++ };
    }
    return f;
  });
}

export function validarConfigFuncionBasica(config: ConfigFuncionBasica): ValidacionConfig {
  if (!CATALOGO_IDS.has(config.id)) {
    return { valido: false, error: `Función "${config.id}" no existe en el catálogo` };
  }
  if (!ZONAS_VALIDAS.includes(config.zona)) {
    return { valido: false, error: `Zona inválida: "${config.zona}". Debe ser: izquierda, centro o derecha` };
  }
  if (!Number.isInteger(config.orden) || config.orden < 0) {
    return { valido: false, error: "Orden debe ser entero >= 0" };
  }
  return { valido: true, config };
}

export function validarPerfilFuncionesBasicas(perfil: PerfilFuncionesBasicas): ValidacionPerfil {
  const ids = new Set<string>();
  for (const fn of perfil.funciones) {
    if (ids.has(fn.id)) {
      return { valido: false, error: `Ids duplicados: "${fn.id}"` };
    }
    ids.add(fn.id);

    const validacion = validarConfigFuncionBasica(fn);
    if (!validacion.valido) {
      return { valido: false, error: validacion.error };
    }

    if (!CATALOGO_IDS.has(fn.id)) {
      return { valido: false, error: `Función "${fn.id}" no existe en el catálogo` };
    }
  }

  for (const zona of ZONAS_VALIDAS) {
    const ordenes = new Set<number>();
    for (const fn of perfil.funciones) {
      if (fn.zona === zona && fn.visible) {
        if (ordenes.has(fn.orden)) {
          return { valido: false, error: `Orden duplicado en zona "${zona}": ${fn.orden}` };
        }
        ordenes.add(fn.orden);
      }
    }
  }

  return { valido: true, perfil };
}

export function moverFuncionEntreZonas(perfil: PerfilFuncionesBasicas, funcionId: string, nuevaZona: ZonaDock): PerfilFuncionesBasicas {
  const idx = perfil.funciones.findIndex((f) => f.id === funcionId);
  if (idx === -1) return perfil;
  const fn = perfil.funciones[idx];
  if (fn.zona === nuevaZona) return perfil;

  const zonaOrigen = fn.zona;
  const visiblesOrigen = perfil.funciones.filter((f) => f.zona === zonaOrigen && f.visible).length;

  const visiblesDestino = perfil.funciones.filter((f) => f.zona === nuevaZona && f.visible).length;

  const siguiente = perfil.funciones.map((f, i) => {
    if (i === idx) return { ...f, zona: nuevaZona, orden: visiblesDestino };
    return f;
  });

  return { ...perfil, funciones: reindexarOrdenesZona(siguiente, zonaOrigen) };
}

export function reordenarFuncionesEnZona(perfil: PerfilFuncionesBasicas, zona: ZonaDock, funcionId: string, nuevoOrden: number): PerfilFuncionesBasicas {
  const idx = perfil.funciones.findIndex((f) => f.id === funcionId);
  if (idx === -1) return perfil;
  const fn = perfil.funciones[idx];
  if (fn.zona !== zona || !fn.visible) return perfil;
  if (fn.orden === nuevoOrden) return perfil;

  const visibles = perfil.funciones
    .filter((f) => f.zona === zona && f.visible)
    .sort((a, b) => a.orden - b.orden);
  const maxOrden = visibles.length - 1;
  const destino = Math.max(0, Math.min(Math.trunc(nuevoOrden), maxOrden));
  if (destino === fn.orden) return perfil;

  const siguiente = perfil.funciones.map((f) => {
    if (f.id === funcionId) return { ...f, orden: destino };
    if (f.zona === zona && f.visible) {
      if (fn.orden < destino && f.orden > fn.orden && f.orden <= destino) {
        return { ...f, orden: f.orden - 1 };
      }
      if (fn.orden > destino && f.orden >= destino && f.orden < fn.orden) {
        return { ...f, orden: f.orden + 1 };
      }
    }
    return f;
  });

  return { ...perfil, funciones: siguiente };
}

export function toggleVisibilidadFuncion(perfil: PerfilFuncionesBasicas, funcionId: string, visible: boolean): PerfilFuncionesBasicas {
  const idx = perfil.funciones.findIndex((f) => f.id === funcionId);
  if (idx === -1) return perfil;
  const fn = perfil.funciones[idx];
  if (fn.visible === visible) return perfil;

  if (visible) {
    const visiblesEnZona = perfil.funciones.filter((f) => f.zona === fn.zona && f.visible).length;
    const siguiente = perfil.funciones.map((f, i) => (i === idx ? { ...f, visible: true, orden: visiblesEnZona } : f));
    return { ...perfil, funciones: siguiente };
  } else {
    const siguiente = perfil.funciones.map((f, i) => (i === idx ? { ...f, visible: false } : f));
    return { ...perfil, funciones: reindexarOrdenesZona(siguiente, fn.zona) };
  }
}

export function actualizarIconoFuncion(perfil: PerfilFuncionesBasicas, funcionId: string, iconoPersonalizado: string | undefined): PerfilFuncionesBasicas {
  const idx = perfil.funciones.findIndex((f) => f.id === funcionId);
  if (idx === -1) return perfil;
  const fn = perfil.funciones[idx];
  if (fn.iconoPersonalizado === iconoPersonalizado) return perfil;

  const siguiente = perfil.funciones.map((f, i) =>
    i === idx ? { ...f, iconoPersonalizado } : f
  );
  return { ...perfil, funciones: siguiente };
}

const STORAGE_KEY = "starseed.funciones-basicas.perfil.v1";

export interface PerfilFuncionesBasicasGuardado {
  version: number;
  funciones: ConfigFuncionBasica[];
}

export function normalizarPerfilCargado(guardado: PerfilFuncionesBasicasGuardado): PerfilFuncionesBasicas {
  const funcionesValidas = guardado.funciones.filter((f) => CATALOGO_IDS.has(f.id) && ZONAS_VALIDAS.includes(f.zona));
  const porZona = new Map<ZonaDock, ConfigFuncionBasica[]>();
  for (const zona of ZONAS_VALIDAS) porZona.set(zona, []);

  for (const fn of funcionesValidas) {
    if (fn.visible) porZona.get(fn.zona)!.push(fn);
  }

  const reindexadas: ConfigFuncionBasica[] = [];
  for (const zona of ZONAS_VALIDAS) {
    const lista = porZona.get(zona)!;
    lista.sort((a, b) => a.orden - b.orden);
    lista.forEach((fn, i) => reindexadas.push({ ...fn, orden: i }));
  }

  for (const fn of funcionesValidas) {
    if (!fn.visible) reindexadas.push(fn);
  }

  for (const catalogo of CATALOGO_FUNCIONES_BASICAS) {
    if (!reindexadas.some((f) => f.id === catalogo.id)) {
      const zonaDefecto: ZonaDock = "izquierda";
      const visiblesEnZona = reindexadas.filter((f) => f.zona === zonaDefecto && f.visible).length;
      reindexadas.push({ id: catalogo.id, visible: false, zona: zonaDefecto, orden: visiblesEnZona });
    }
  }

  return { version: guardado.version ?? 1, funciones: reindexadas };
}

export function cargarPerfilFuncionesBasicas(): PerfilFuncionesBasicas {
  if (typeof window === "undefined") return PERFIL_DEFECTO_FUNCIONES_BASICAS;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return PERFIL_DEFECTO_FUNCIONES_BASICAS;
    const guardado = JSON.parse(raw) as PerfilFuncionesBasicasGuardado;
    const normalizado = normalizarPerfilCargado(guardado);
    const validacion = validarPerfilFuncionesBasicas(normalizado);
    if (!validacion.valido) return PERFIL_DEFECTO_FUNCIONES_BASICAS;
    return validacion.perfil!;
  } catch {
    return PERFIL_DEFECTO_FUNCIONES_BASICAS;
  }
}

export function guardarPerfilFuncionesBasicas(perfil: PerfilFuncionesBasicas): void {
  if (typeof window === "undefined") return;
  try {
    const validacion = validarPerfilFuncionesBasicas(perfil);
    if (!validacion.valido) return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: perfil.version, funciones: perfil.funciones }));
  } catch {
    // noop: cuota llena o storage bloqueado
  }
}