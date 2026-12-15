export type TipoBoton = "ir" | "comando" | "eje" | "tecla";

export interface Boton {
  id: string;
  etiqueta: string;
  tipo: TipoBoton;
  protocolo?: string;
  codigo?: string;
  eje?: "x" | "y";
  tecla?: string;
}

export interface MandoTipo {
  id: string;
  nombre: string;
  botones: readonly Boton[];
}

export function validarMando(m: MandoTipo): { ok: true } | { ok: false; errores: string[] } {
  const errores: string[] = [];

  if (!m.id || typeof m.id !== "string") {
    errores.push("id obligatorio");
  }
  if (!m.nombre || typeof m.nombre !== "string") {
    errores.push("nombre obligatorio");
  }
  if (!Array.isArray(m.botones) || m.botones.length === 0) {
    errores.push("al menos un botón requerido");
  } else {
    const ids = new Set<string>();
    for (const b of m.botones) {
      if (!b.id || typeof b.id !== "string") {
        errores.push(`botón sin id: ${b.etiqueta}`);
      } else if (ids.has(b.id)) {
        errores.push(`id de botón duplicado: ${b.id}`);
      } else {
        ids.add(b.id);
      }
      if (!b.etiqueta || typeof b.etiqueta !== "string") {
        errores.push(`botón ${b.id} sin etiqueta`);
      }
      if (!b.tipo || !["ir", "comando", "eje", "tecla"].includes(b.tipo)) {
        errores.push(`botón ${b.id}: tipo inválido`);
      }
      if (b.tipo === "ir") {
        if (!b.protocolo || typeof b.protocolo !== "string") {
          errores.push(`botón IR ${b.id}: protocolo requerido`);
        }
        if (!b.codigo || typeof b.codigo !== "string") {
          errores.push(`botón IR ${b.id}: código requerido`);
        }
      }
      if (b.tipo === "eje" && !b.eje) {
        errores.push(`botón eje ${b.id}: eje requerido (x|y)`);
      }
      if (b.tipo === "tecla" && !b.tecla) {
        errores.push(`botón tecla ${b.id}: tecla requerida`);
      }
    }
  }

  if (errores.length > 0) return { ok: false, errores };
  return { ok: true };
}

export function nuevoMando(id: string, nombre: string, botones: readonly Boton[]): MandoTipo {
  return { id, nombre, botones };
}