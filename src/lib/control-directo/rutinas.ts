import { formatearOrden, esOrden, Orden, parsearLinea } from "./gramatica";
import { crearPlanificadorFalso } from "./sesion";
import { crearControlDirecto } from "./crear-control";
import type { ModoCompuerta } from "./compuerta";
import type { ResultadoSesion } from "./sesion";

export interface Rutina {
  nombre: string;
  pasos: string[];
}

function tieneTipoSeguroOClave(texto: string): boolean {
  const lower = texto.toLowerCase();
  const patronesProhibidos = [
    /type\s*:\s*/i,
    /password/i,
    /api_key/i,
    /secret/i,
    /token\s*[:=]/i,
  ];
  return patronesProhibidos.some((p) => p.test(texto));
}

export function rutinaDeSesion(resultado: ResultadoSesion, nombre: string): Rutina {
  const pasosEjecutados: string[] = [];
  for (const linea of resultado.plan) {
    if (linea.ejecutada && pasosEjecutados.length < 40) {
      if (!tieneTipoSeguroOClave(linea.linea)) {
        const parseado = parsearLinea(linea.linea);
        const forma = formatearOrden(({ verbo: "unknown", args: {}, raw: linea.linea, indice: 0 } as unknown as Orden));
        pasosEjecutados.push(forma);
      }
    }
  }
  return { nombre, pasos: pasosEjecutados };
}

export function repetirRutina(rutina: Rutina, opciones: { modo?: ModoCompuerta } = {}): Promise<ResultadoSesion> {
  const pasosFormateados = rutina.pasos.map((p) => [p]);
  const planificador = crearPlanificadorFalso(pasosFormateados as string[][], {
    trozo: 0,
  });
  const modo = opciones.modo ?? "ensayo";
  const control = crearControlDirecto({
    modo,
    planificador,
    decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 }),
    compuerta: async () => ({ ejecutar: true, modo, requiereConfirmacion: true, veredicto: "permitir" }),
    ejecutor: async () => ({ ok: true }),
  });
  return control.ejecutar(rutina.nombre);
}