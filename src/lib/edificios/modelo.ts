import {
  type Edificio,
  type Piso,
  type Vínculo,
  type TipoVinculo,
  type AmbitEdificio,
  type FuncionPiso,
} from "./tipos";

const FUNCIONES_VALIDAS: FuncionPiso[] = ["desarrollo", "comunidad", "recursos", "operaciones", "biblioteca", "libre"];

export function generarIdEdificio(): string {
  return `e_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generarIdPiso(): string {
  return `p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function generarIdVinculo(): string {
  return `v_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function tipoVinculoEsValido(tipo: string): tipo is TipoVinculo {
  return ["contiene", "sincroniza", "alimenta", "ejecuta", "refleja"].includes(tipo);
}

export function validarEdificio(ed: Partial<Edificio>): boolean {
  if (!ed.id || typeof ed.id !== "string") return false;
  if (!ed.dueño || typeof ed.dueño !== "string") return false;
  if (!ed.nombre || typeof ed.nombre !== "string") return false;
  const ambitosValidos: AmbitEdificio[] = ["genesis", "poligenesis", "metagenesis", "libre"];
  if (!ambitosValidos.includes(ed.ambito)) return false;
  if (!Array.isArray(ed.pisos)) return false;
  if (!Array.isArray(ed.vínculos)) return false;
  if (!Array.isArray(ed.piezas)) return false;
  return true;
}

export function validarPiso(p: Partial<Piso>): boolean {
  if (!p.id || typeof p.id !== "string") return false;
  if (!p.nombre || typeof p.nombre !== "string") return false;
  if (!p.funcion || typeof p.funcion !== "string") return false;
  if (!FUNCIONES_VALIDAS.includes(p.funcion as FuncionPiso)) return false;
  if (!Array.isArray(p.piezas)) return false;
  if (!Array.isArray(p.vistas)) return false;
  if (!Array.isArray(p.permisos)) return false;
  if (!p.asignacion || typeof p.asignacion !== "object") return false;
  return true;
}

export function validarVinculo(v: Partial<Vínculo>): boolean {
  if (!v.id || typeof v.id !== "string") return false;
  if (!v.origenId || typeof v.origenId !== "string") return false;
  if (!v.destinoId || typeof v.destinoId !== "string") return false;
  if (!tipoVinculoEsValido(v.tipo)) return false;
  return true;
}

export function vecinosDePiso(ed: Edificio, pisoId: string): string[] {
  const vecinos = new Set<string>();
  for (const v of ed.vínculos) {
    if (v.origenId === pisoId) {
      vecinos.add(v.destinoId);
    }
    if (v.destinoId === pisoId) {
      vecinos.add(v.origenId);
    }
  }
  return Array.from(vecinos);
}

export function pisosPorFuncion(ed: Edificio, funcion: Piso["funcion"]): Piso[] {
  return ed.pisos.filter((p) => p.funcion === funcion);
}

export function pisosDeNodo(ed: Edificio, nodoId: string): Piso[] {
  return ed.pisos.filter((p) => p.asignacion.nodos.includes(nodoId));
}

export function crearEdificio(
  id: string,
  dueño: string,
  nombre: string,
  ambito: AmbitEdificio
): Edificio {
  return {
    id,
    dueño,
    nombre,
    ambito,
    pisos: [],
    vínculos: [],
    piezas: [],
  };
}

export function crearPiso(
  id: string,
  nombre: string,
  funcion: Piso["funcion"],
  vistas: Piso["vistas"] = [{ tipo: "2D", activo: true }]
): Piso {
  return {
    id,
    nombre,
    funcion,
    piezas: [],
    vistas,
    permisos: [],
    asignacion: {
      nodos: [],
      neuronas: [],
      capaTransmision: "",
    },
  };
}

export function crearVinculo(
  origenId: string,
  destinoId: string,
  tipo: TipoVinculo
): Vínculo {
  return {
    id: generarIdVinculo(),
    origenId,
    destinoId,
    tipo,
  };
}

export function anadirPiso(ed: Edificio, piso: Piso): Edificio {
  return {
    ...ed,
    pisos: [...ed.pisos, piso],
    updatedAt: new Date().toISOString(),
  };
}

export function quitarPiso(ed: Edificio, pisoId: string): Edificio {
  const pisoARecuperar = ed.pisos.find((p) => p.id === pisoId);
  const nuevosPisos = ed.pisos.filter((p) => p.id !== pisoId);
  const nuevosVinculos = ed.vínculos.filter(
    (v) => v.origenId !== pisoId && v.destinoId !== pisoId
  );
  return {
    ...ed,
    pisos: nuevosPisos,
    vínculos: nuevosVinculos,
    piezas: ed.piezas.filter((pieza) => !pisoARecuperar?.piezas.includes(pieza.id)),
    updatedAt: new Date().toISOString(),
  };
}

export function renombrarPiso(ed: Edificio, pisoId: string, nuevoNombre: string): Edificio {
  return {
    ...ed,
    pisos: ed.pisos.map((p) =>
      p.id === pisoId ? { ...p, nombre: nuevoNombre } : p
    ),
    updatedAt: new Date().toISOString(),
  };
}

export function anadirVinculo(ed: Edificio, vínculo: Vínculo): Edificio {
  return {
    ...ed,
    vínculos: [...ed.vínculos, vínculo],
    updatedAt: new Date().toISOString(),
  };
}

export function quitarVinculo(ed: Edificio, vínculoId: string): Edificio {
  return {
    ...ed,
    vínculos: ed.vínculos.filter((v) => v.id !== vínculoId),
    updatedAt: new Date().toISOString(),
  };
}

export function vinculosSinExtremosHuérfanos(ed: Edificio): boolean {
  const idsPisos = new Set(ed.pisos.map((p) => p.id));
  const idsPiezas = new Set(ed.piezas.map((pieza) => pieza.id));
  for (const v of ed.vínculos) {
    if (!idsPisos.has(v.origenId) && !idsPiezas.has(v.origenId)) return false;
    if (!idsPisos.has(v.destinoId) && !idsPiezas.has(v.destinoId)) return false;
  }
  return true;
}

export function hayCiclos(ed: Edificio): boolean {
  const grafo = new Map<string, Set<string>>();
  for (const p of ed.pisos) {
    grafo.set(p.id, new Set());
  }
  for (const v of ed.vínculos) {
    if (grafo.has(v.origenId)) {
      grafo.get(v.origenId)!.add(v.destinoId);
    }
  }
  const visitado = new Set<string>();
  const pila = new Set<string>();

  function dfs(nodo: string): boolean {
    visitado.add(nodo);
    pila.add(nodo);
    for (const vecino of grafo.get(nodo) || []) {
      if (!visitado.has(vecino)) {
        if (dfs(vecino)) return true;
      } else if (pila.has(vecino)) {
        return true;
      }
    }
    pila.delete(nodo);
    return false;
  }

  for (const p of ed.pisos) {
    if (!visitado.has(p.id)) {
      if (dfs(p.id)) return true;
    }
  }
  return false;
}

export function validarEdificioCompleto(ed: Edificio): { valido: boolean; errores: string[] } {
  const errores: string[] = [];

  if (!validarEdificio(ed)) {
    errores.push("Edificio inválido: faltan id, dueño, nombre o ámbito");
  }

  for (const piso of ed.pisos) {
    if (!validarPiso(piso)) {
      errores.push(`Piso inválido: ${piso.id || "sin id"}`);
    }
  }

  for (const vínculo of ed.vínculos) {
    if (!validarVinculo(vínculo)) {
      errores.push(`Vínculo inválido: ${vínculo.id || "sin id"}`);
    }
  }

  if (!vinculosSinExtremosHuérfanos(ed)) {
    errores.push("Hay vínculos con extremos huérfanos");
  }

  return { valido: errores.length === 0, errores };
}

function padreObjeto(obj: Record<string, unknown>, clave: string): boolean {
  return typeof obj[clave] === "object" && obj[clave] !== null && !Array.isArray(obj[clave]);
}

export function migrarEdificioDesdeVersion1(
  dato: Record<string, unknown>
): Edificio | null {
  try {
    const id = typeof dato["id"] === "string" ? dato["id"] : generarIdEdificio();
    const dueño = typeof dato["dueño"] === "string" ? dato["dueño"] : "";
    const nombre = typeof dato["nombre"] === "string" ? dato["nombre"] : "Edificio migrado";

    const pisosRaw = Array.isArray(dato["pisos"]) ? dato["pisos"] : [];
    const pisos: Piso[] = pisosRaw.map((p: unknown) => {
      if (!padreObjeto(p as Record<string, unknown>, "id")) return null as unknown as Piso;
      const pr = p as Record<string, unknown>;
      return {
        id: typeof pr["id"] === "string" ? pr["id"] : generarIdPiso(),
        nombre: typeof pr["nombre"] === "string" ? pr["nombre"] : "Piso",
        funcion: typeof pr["funcion"] === "string" ? pr["funcion"] as Piso["funcion"] : "libre",
        piezas: Array.isArray(pr["piezas"]) ? (pr["piezas"] as string[]) : [],
        vistas: Array.isArray(pr["vistas"]) && pr["vistas"].length > 0
          ? (pr["vistas"] as Piso["vistas"])
          : [{ tipo: "2D", activo: true }],
        permisos: Array.isArray(pr["permisos"]) ? (pr["permisos"] as Piso["permisos"]) : [],
        asignacion: padreObjeto(pr, "asignacion")
          ? {
              nodos: Array.isArray(pr.asignacion["nodos"]) ? (pr.asignacion["nodos"] as string[]) : [],
              neuronas: Array.isArray(pr.asignacion["neuronas"]) ? (pr.asignacion["neuronas"] as string[]) : [],
              capaTransmision: typeof pr.asignacion["capaTransmision"] === "string"
                ? pr.asignacion["capaTransmision"]
                : "",
            }
          : { nodos: [], neuronas: [], capaTransmision: "" },
      };
    }).filter((p): p is Piso => p !== null);

    const vínculosRaw = Array.isArray(dato["vínculos"]) ? dato["vínculos"] : [];
    const vínculos: Vínculo[] = vínculosRaw.map((v: unknown) => {
      if (!padreObjeto(v as Record<string, unknown>, "id")) return null as unknown as Vínculo;
      const vr = v as Record<string, unknown>;
      return {
        id: typeof vr["id"] === "string" ? vr["id"] : generarIdVinculo(),
        origenId: typeof vr["origenId"] === "string" ? vr["origenId"] : "",
        destinoId: typeof vr["destinoId"] === "string" ? vr["destinoId"] : "",
        tipo: typeof vr["tipo"] === "string" && tipoVinculoEsValido(vr["tipo"])
          ? vr["tipo"] as TipoVinculo
          : "contiene",
      };
    }).filter((v): v is Vínculo => v !== null);

    const piezasRaw = Array.isArray(dato["piezas"]) ? dato["piezas"] : [];
    const piezas = piezasRaw.filter((p): p is import("./tipos").Pieza =>
      padreObjeto(p as Record<string, unknown>, "id")
    );

    return {
      id,
      dueño,
      nombre,
      ambito: (typeof dato["ambito"] === "string"
        ? dato["ambito"]
        : "libre") as AmbitEdificio,
      pisos,
      vínculos,
      piezas,
      configuracion: padreObjeto(dato, "configuracion")
        ? (dato["configuracion"] as Record<string, unknown>)
        : {},
    };
  } catch {
    return null;
  }
}