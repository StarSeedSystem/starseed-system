import { formatearOrden, esOrden, Orden, parsearLinea } from "./gramatica";
import { crearPlanificadorFalso } from "./sesion";
import { crearControlDirecto } from "./crear-control";
import { redactar } from "./redactar";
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

export function rutinaDeSesion(resultado: Pick<ResultadoSesion, "plan">, nombre: string): Rutina {
  const pasosEjecutados: string[] = [];
  for (const linea of resultado.plan) {
    if (linea.ejecutada && pasosEjecutados.length < 40) {
      // La rutina se guarda en claro: un paso con un secreto se deja fuera (FTA1221G).
      if (!tieneTipoSeguroOClave(linea.linea) && redactar(linea.linea) === linea.linea) {
        const parseado = parsearLinea(linea.linea);
        const forma = formatearOrden(({ verbo: "unknown", args: {}, raw: linea.linea, indice: 0 } as unknown as Orden));
        pasosEjecutados.push(forma);
      }
    }
  }
  return { nombre: redactar(nombre), pasos: pasosEjecutados };
}

export function repetirRutina(rutina: Rutina, opciones: { modo?: ModoCompuerta } = {}): Promise<ResultadoSesion> {
  // Un turno por paso y el cierre: sin «done» el guion repite el último paso, y con más de 6 pasos
  // el tope de turnos de fábrica cortaba la rutina a medias.
  const turnos = rutina.pasos.map((p) => [p]);
  if (!/^done\b/i.test(rutina.pasos.at(-1) ?? "")) turnos.push(["done"]);
  const planificador = crearPlanificadorFalso(turnos, {
    trozo: 0,
  });
  const modo = opciones.modo ?? "ensayo";
  const control = crearControlDirecto({
    modo,
    planificador,
    limites: { turnos: turnos.length },
    decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false, riesgo: 0 }),
    compuerta: async () => ({ ejecutar: true, modo, requiereConfirmacion: true, veredicto: "permitir" }),
    ejecutor: async () => ({ ok: true }),
  });
  return control.ejecutar(rutina.nombre);
}