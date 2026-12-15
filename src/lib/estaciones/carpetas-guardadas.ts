export interface EstacionGuardada {
  id: string;
  nombre: string;
  carpetaId: string | null;
  guardadaEn: number;
}

export interface Carpeta {
  id: string;
  nombre: string;
  padreId: string | null;
}

export interface Biblioteca {
  carpetas: Carpeta[];
  estaciones: EstacionGuardada[];
}

export function bibliotecaVacia(): Biblioteca {
  return { carpetas: [], estaciones: [] };
}

function recortarNombre(nombre: string): string {
  return nombre.trim().slice(0, 60);
}

function nombreExisteEnPadre(b: Biblioteca, nombre: string, padreId: string | null, excluirId?: string): boolean {
  const normalizado = nombre.toLowerCase();
  return b.carpetas.some(
    (c) => c.id !== excluirId && c.padreId === padreId && c.nombre.toLowerCase() === normalizado
  );
}

function obtenerProfundidad(b: Biblioteca, carpetaId: string | null): number {
  if (!carpetaId) return 0;
  const carpeta = b.carpetas.find((c) => c.id === carpetaId);
  if (!carpeta) return 0;
  return 1 + obtenerProfundidad(b, carpeta.padreId);
}

function contarCarpetas(b: Biblioteca): number {
  return b.carpetas.length;
}

function obtenerDescendientes(b: Biblioteca, carpetaId: string): string[] {
  const hijos = b.carpetas.filter((c) => c.padreId === carpetaId).map((c) => c.id);
  let descendientes = [...hijos];
  for (const hijo of hijos) {
    descendientes = descendientes.concat(obtenerDescendientes(b, hijo));
  }
  return descendientes;
}

function formaCiclo(b: Biblioteca, carpetaId: string, nuevoPadreId: string | null): boolean {
  if (!nuevoPadreId) return false;
  if (carpetaId === nuevoPadreId) return true;
  const descendientes = obtenerDescendientes(b, carpetaId);
  return descendientes.includes(nuevoPadreId);
}

export function crearCarpeta(
  b: Biblioteca,
  id: string,
  nombre: string,
  padreId: string | null
): Biblioteca {
  const nombreRecortado = recortarNombre(nombre);
  if (!nombreRecortado) return b;
  if (b.carpetas.some((c) => c.id === id)) return b;
  if (nombreExisteEnPadre(b, nombreRecortado, padreId)) return b;
  if (padreId && !b.carpetas.some((c) => c.id === padreId)) return b;
  if (obtenerProfundidad(b, padreId) >= 4) return b;
  if (contarCarpetas(b) >= 100) return b;

  const nuevaCarpeta: Carpeta = { id, nombre: nombreRecortado, padreId };
  return { ...b, carpetas: [...b.carpetas, nuevaCarpeta] };
}

export function renombrarCarpeta(
  b: Biblioteca,
  id: string,
  nuevoNombre: string
): Biblioteca {
  const idx = b.carpetas.findIndex((c) => c.id === id);
  if (idx === -1) return b;

  const carpeta = b.carpetas[idx];
  const nombreRecortado = recortarNombre(nuevoNombre);
  if (!nombreRecortado) return b;
  if (nombreExisteEnPadre(b, nombreRecortado, carpeta.padreId, id)) return b;

  const nuevasCarpetas = [...b.carpetas];
  nuevasCarpetas[idx] = { ...carpeta, nombre: nombreRecortado };
  return { ...b, carpetas: nuevasCarpetas };
}

export function moverCarpeta(
  b: Biblioteca,
  id: string,
  nuevoPadreId: string | null
): Biblioteca {
  const idx = b.carpetas.findIndex((c) => c.id === id);
  if (idx === -1) return b;
  if (nuevoPadreId && !b.carpetas.some((c) => c.id === nuevoPadreId)) return b;
  if (formaCiclo(b, id, nuevoPadreId)) return b;
  if (nuevoPadreId && obtenerProfundidad(b, nuevoPadreId) >= 4) return b;

  const carpeta = b.carpetas[idx];
  const nuevasCarpetas = [...b.carpetas];
  nuevasCarpetas[idx] = { ...carpeta, padreId: nuevoPadreId };
  return { ...b, carpetas: nuevasCarpetas };
}

export function eliminarCarpeta(b: Biblioteca, id: string): Biblioteca {
  const idx = b.carpetas.findIndex((c) => c.id === id);
  if (idx === -1) return b;

  const descendientes = obtenerDescendientes(b, id);
  const idsAEliminar = new Set([id, ...descendientes]);

  const carpetasRestantes = b.carpetas.filter((c) => !idsAEliminar.has(c.id));
  const estacionesActualizadas = b.estaciones.map((e) =>
    idsAEliminar.has(e.carpetaId ?? "") ? { ...e, carpetaId: null } : e
  );

  return { carpetas: carpetasRestantes, estaciones: estacionesActualizadas };
}

export function guardarEstacion(b: Biblioteca, estacion: EstacionGuardada): Biblioteca {
  if (b.estaciones.some((e) => e.id === estacion.id)) return b;
  if (b.estaciones.length >= 500) return b;
  if (estacion.carpetaId && !b.carpetas.some((c) => c.id === estacion.carpetaId)) return b;

  return { ...b, estaciones: [...b.estaciones, estacion] };
}

export function moverEstacion(
  b: Biblioteca,
  estacionId: string,
  carpetaId: string | null
): Biblioteca {
  const idx = b.estaciones.findIndex((e) => e.id === estacionId);
  if (idx === -1) return b;
  if (carpetaId && !b.carpetas.some((c) => c.id === carpetaId)) return b;

  const estacion = b.estaciones[idx];
  const nuevasEstaciones = [...b.estaciones];
  nuevasEstaciones[idx] = { ...estacion, carpetaId };
  return { ...b, estaciones: nuevasEstaciones };
}

export function quitarEstacion(b: Biblioteca, estacionId: string): Biblioteca {
  const idx = b.estaciones.findIndex((e) => e.id === estacionId);
  if (idx === -1) return b;

  const nuevasEstaciones = b.estaciones.filter((e) => e.id !== estacionId);
  return { ...b, estaciones: nuevasEstaciones };
}

export function estacionesDe(b: Biblioteca, carpetaId: string | null): EstacionGuardada[] {
  return b.estaciones
    .filter((e) => e.carpetaId === carpetaId)
    .sort((a, b) => b.guardadaEn - a.guardadaEn);
}

export function rutaDeCarpeta(b: Biblioteca, id: string): string[] {
  const carpeta = b.carpetas.find((c) => c.id === id);
  if (!carpeta) return [];

  const ruta: string[] = [];
  let actual: Carpeta | undefined = carpeta;
  while (actual) {
    ruta.unshift(actual.nombre);
    actual = actual.padreId ? b.carpetas.find((c) => c.id === actual!.padreId) : undefined;
  }
  return ruta;
}

function detectarCiclos(carpetas: Carpeta[]): Set<string> {
  const visitados = new Set<string>();
  const enPila = new Set<string>();
  const pila: string[] = [];
  const ciclos = new Set<string>();

  function dfs(id: string) {
    if (enPila.has(id)) {
      const idx = pila.indexOf(id);
      if (idx !== -1) {
        for (let i = idx; i < pila.length; i++) {
          ciclos.add(pila[i]);
        }
      }
      return;
    }
    if (visitados.has(id)) return;

    visitados.add(id);
    enPila.add(id);
    pila.push(id);

    const carpeta = carpetas.find((c) => c.id === id);
    if (carpeta?.padreId) {
      dfs(carpeta.padreId);
    }

    pila.pop();
    enPila.delete(id);
  }

  for (const c of carpetas) {
    dfs(c.id);
  }
  return ciclos;
}

export function sanearBiblioteca(x: unknown): Biblioteca {
  if (!x || typeof x !== "object") return bibliotecaVacia();

  const obj = x as Record<string, unknown>;
  const carpetasRaw = Array.isArray(obj.carpetas) ? obj.carpetas : [];
  const estacionesRaw = Array.isArray(obj.estaciones) ? obj.estaciones : [];

  const carpetasValidas: Carpeta[] = [];
  const idsCarpetas = new Set<string>();

  for (const item of carpetasRaw) {
    if (!item || typeof item !== "object") continue;
    const c = item as Record<string, unknown>;
    if (typeof c.id !== "string" || typeof c.nombre !== "string") continue;
    if (idsCarpetas.has(c.id)) continue;
    carpetasValidas.push({ id: c.id, nombre: recortarNombre(c.nombre), padreId: null });
    idsCarpetas.add(c.id);
  }

  for (const c of carpetasValidas) {
    const item = carpetasRaw.find((r) => r && typeof r === "object" && (r as Record<string, unknown>).id === c.id);
    if (!item) continue;
    const raw = item as Record<string, unknown>;
    const padreIdRaw = typeof raw.padreId === "string" ? raw.padreId : null;
    if (padreIdRaw && idsCarpetas.has(padreIdRaw)) {
      c.padreId = padreIdRaw;
    }
  }

  const ciclos = detectarCiclos(carpetasValidas);
  const carpetasSinCiclos = carpetasValidas.map((c) =>
    ciclos.has(c.id) ? { ...c, padreId: null } : c
  );

  const estacionesValidas: EstacionGuardada[] = [];
  const idsEstaciones = new Set<string>();

  for (const item of estacionesRaw) {
    if (!item || typeof item !== "object") continue;
    const e = item as Record<string, unknown>;
    if (typeof e.id !== "string" || typeof e.nombre !== "string" || typeof e.guardadaEn !== "number") continue;
    if (idsEstaciones.has(e.id)) continue;
    const carpetaId = typeof e.carpetaId === "string" && idsCarpetas.has(e.carpetaId) ? e.carpetaId : null;
    estacionesValidas.push({ id: e.id, nombre: e.nombre, carpetaId, guardadaEn: e.guardadaEn });
    idsEstaciones.add(e.id);
  }

  return { carpetas: carpetasSinCiclos, estaciones: estacionesValidas };
}
