// (UNI1223A) Las neuronas REALES de la cuenta como ofertas para el lanzador: las que están conectadas por
// la malla y han marcado apps para usarse desde fuera. Puro: el estado de la malla y los catálogos llegan
// como datos. Nada se inventa: lo que no se ha medido (RAM libre, batería) no se declara.
import { planificar, type ResultadoPlanificacion } from "./bolsa";
import type { OfertaNeurona } from "./oferta";

/** Lo que se mira de cada fila de la malla (`DispositivoMallaRow`). */
export type NeuronaDeMalla = {
  syncDeviceId?: string;
  nombre: string;
  esEsteDispositivo: boolean;
  enlace: { estado: string; latenciaMs?: number };
};
export type CatalogoDeNeurona = { apps: string[]; nucleos?: number };
/** App instalada en otra neurona, tal como la llama su sistema. */
export type AppDeNeurona = { id: string; nombre: string; destino: string; neurona: string };

/** Latencia a partir de la que usar una ventana a distancia deja de ser cómodo (contrato §9). */
export const LATENCIA_VENTANA_MS = 150;

const normal = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\.(app|exe)$/, "").replace(/[^a-z0-9]+/g, " ").trim();

/** Id de una app remota: el de la app del catálogo si es la misma; si no, uno propio. */
export function idDeApp(nombre: string, catalogo: readonly { id: string; name: string }[]): string {
  const n = normal(nombre);
  return catalogo.find((a) => normal(a.name) === n)?.id ?? `remota:${n || nombre}`;
}

export function appsDeMisNeuronas(
  neuronas: readonly NeuronaDeMalla[],
  catalogos: ReadonlyMap<string, CatalogoDeNeurona>,
  catalogo: readonly { id: string; name: string }[],
): AppDeNeurona[] {
  return neuronas.flatMap((n) => {
    const destino = n.syncDeviceId;
    if (!destino || n.esEsteDispositivo || n.enlace.estado !== "conectado") return [];
    return (catalogos.get(destino)?.apps ?? []).map((nombre) => ({ id: idDeApp(nombre, catalogo), nombre, destino, neurona: n.nombre }));
  });
}

/** Una oferta por neurona conectada que presta apps. `miId` es quien las va a usar: la latencia es con él. */
export function ofertasDeMisNeuronas(
  neuronas: readonly NeuronaDeMalla[],
  catalogos: ReadonlyMap<string, CatalogoDeNeurona>,
  apps: readonly AppDeNeurona[],
  yo: { cuentaId: string; miId: string; t: number },
): OfertaNeurona[] {
  const destinos = [...new Set(apps.map((a) => a.destino))];
  return destinos.map((destino) => {
    const n = neuronas.find((x) => x.syncDeviceId === destino);
    const latencia = n?.enlace.latenciaMs;
    return {
      nodoId: destino,
      cuentaId: yo.cuentaId,
      medio: "malla",
      computo: { nucleos: catalogos.get(destino)?.nucleos ?? 1, ramLibreMb: 0, gpu: false, motores: [] },
      almacen: { prestaMb: 0, volumenes: [] },
      apps: apps.filter((a) => a.destino === destino).map((a) => ({ id: a.id, version: "" })),
      enlaces: { latenciaMs: latencia === undefined ? {} : { [yo.miId]: latencia } },
      energia: { enUso: false },
      presta: { cuenta: true, grupos: [], publico: false, topes: { cpuPct: 100, ramMb: 0, discoMb: 0, soloCargando: false } },
      t: yo.t,
    };
  });
}

/** Qué neurona serviría mejor la ventana de esta app. La app ya corre allí: no se le pide RAM aparte. */
export function planDeVentana(appId: string, ofertas: OfertaNeurona[], yo: { cuentaId: string; miId: string }): ResultadoPlanificacion {
  return planificar(
    {
      id: `ventana:${appId}`,
      solicitanteId: yo.miId,
      contexto: { tipo: "cuenta", id: yo.cuentaId, privado: true },
      partes: [{ clase: "ventana", necesita: { appId, ramMb: 0 }, latenciaMaxMs: LATENCIA_VENTANA_MS }],
    },
    ofertas,
  );
}
