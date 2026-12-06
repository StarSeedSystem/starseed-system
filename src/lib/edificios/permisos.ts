import { type Permiso, type Edificio, type Piso, type Pieza } from "./tipos";

export type NivelPermiso = "ver" | "editar" | "ejecutar";

export type TipoAcceso = "publico" | "privado" | "grupo";

const PERMISOS_POR_DEFECTO: Permiso[] = [];

export function permisoPorDefecto(): Permiso[] {
  return [...PERMISOS_POR_DEFECTO];
}

export function esPrivado(p: Permiso[]): boolean {
  return p.length === 0;
}

export function esPublico(p: Permiso[]): boolean {
  return p.length > 0 && p.every((permiso) => permiso.nivel === "ver");
}

export function tienePermiso(
  permisos: Permiso[],
  quien: string,
  nivel: NivelPermiso
): boolean {
  return permisos.some((permiso) => permiso.quien === quien && permiso.nivel === nivel);
}

export function puedeVer(permisos: Permiso[], quien: string): boolean {
  return permisos.some((permiso) => permiso.quien === quien && permiso.nivel === "ver");
}

export function puedeEditar(permisos: Permiso[], quien: string): boolean {
  return permisos.some(
    (permiso) => (permiso.quien === quien && permiso.nivel === "editar") ||
                (permiso.quien === quien && permiso.nivel === "ejecutar")
  );
}

export function puedeEjecutar(permisos: Permiso[], quien: string): boolean {
  return permisos.some((permiso) => permiso.quien === quien && permiso.nivel === "ejecutar");
}

export function agregarPermiso(
  permisos: Permiso[],
  quien: string,
  nivel: NivelPermiso
): Permiso[] {
  const existente = permisos.find((p) => p.quien === quien);
  if (existente) {
    if (existente.nivel === nivel) return permisos;
    return permisos.map((p) => (p.quien === quien ? { quien, nivel } : p));
  }
  return [...permisos, { quien, nivel }];
}

export function eliminarPermiso(permisos: Permiso[], quien: string): Permiso[] {
  return permisos.filter((p) => p.quien !== quien);
}

export function permisosPiezaVsPiso(
  permisosPieza: Permiso[],
  permisosPiso: Permiso[]
): { pieza: Permiso[]; piso: Permiso[] } {
  const pieza = permisosPieza.length > 0 ? permisosPieza : permisosPiso;
  const piso = permisosPiso;
  return { pieza, piso };
}

const NIVELES_PERMISO = ["ver", "editar", "ejecutar"] as const;

function nivelAMenor(n1: string, n2: string): string {
  const i1 = NIVELES_PERMISO.indexOf(n1 as typeof NIVELES_PERMISO[number]);
  const i2 = NIVELES_PERMISO.indexOf(n2 as typeof NIVELES_PERMISO[number]);
  return i1 < i2 ? n1 : n2;
}

export function heredaPermisosDePiso(
  pieza: Pieza,
  piso: Piso
): Pieza {
  const permisosPieza = pieza.permisos || [];
  const permisosPiso = piso.permisos;

  if (permisosPieza.length === 0) {
    return {
      ...pieza,
      permisos: [...permisosPiso],
    };
  }

  const todos = new Map<string, string>();
  for (const p of permisosPiso) {
    todos.set(p.quien, p.nivel);
  }
  for (const p of permisosPieza) {
    const actual = todos.get(p.quien);
    if (actual === undefined) {
      todos.set(p.quien, p.nivel);
    } else {
      const menor = nivelAMenor(actual, p.nivel);
      todos.set(p.quien, menor);
    }
  }

  const resultados: Permiso[] = [];
  for (const [quien, nivel] of todos) {
    resultados.push({ quien, nivel: nivel as typeof NIVELES_PERMISO[number] });
  }

  return {
    ...pieza,
    permisos: resultados,
  };
}

export function validarPermisosEdificio(ed: Edificio): boolean {
  const todosLosPermisos = [
    ...ed.pisos.flatMap((p) => p.permisos),
  ];
  for (const permiso of todosLosPermisos) {
    if (!permiso.quien || !["ver", "editar", "ejecutar"].includes(permiso.nivel)) {
      return false;
    }
  }
  return true;
}

export function permisoMasAmplioEnPieza(
  pieza: Pieza,
  piso: Piso
): Permiso[] {
  const permsPieza = pieza.permisos || [];
  const permsPiso = piso.permisos;
  if (permsPieza.length === 0) return permsPiso;

  const mapa = new Map<string, string>();
  for (const p of permsPiso) {
    mapa.set(p.quien, p.nivel);
  }
  for (const p of permsPieza) {
    const actual = mapa.get(p.quien);
    if (actual !== undefined) {
      const menor = nivelAMenor(actual, p.nivel);
      mapa.set(p.quien, menor);
    }
  }
  return Array.from(mapa).map(([quien, nivel]) => ({ quien, nivel: nivel as typeof NIVELES_PERMISO[number] }));
}

export function crearPermisosPublicos(quienes: string[]): Permiso[] {
  return quienes.map((q) => ({ quien: q, nivel: "ver" as NivelPermiso }));
}

export function crearPermisosPrivados(quienes: string[]): Permiso[] {
  return [];
}