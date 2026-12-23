// (UNI1223A) Las ventanas de otras neuronas abiertas ahora en este aparato. El lanzador pide con
// `abrirAppRemota` y `VentanasRemotas` (montada una vez con la malla) las pinta.
export type VentanaRemotaAbierta = { id: string; destino: string; neurona: string; app: string };

const NINGUNA: readonly VentanaRemotaAbierta[] = [];
let abiertas: readonly VentanaRemotaAbierta[] = NINGUNA;
const oyentes = new Set<() => void>();
const poner = (v: readonly VentanaRemotaAbierta[]) => { abiertas = v; for (const f of [...oyentes]) f(); };

export const ventanasRemotas = (): readonly VentanaRemotaAbierta[] => abiertas;
export const ventanasRemotasEnServidor = (): readonly VentanaRemotaAbierta[] => NINGUNA;
export function alCambiarVentanas(cb: () => void): () => void {
  oyentes.add(cb);
  return () => { oyentes.delete(cb); };
}

function idNuevo(): string {
  return globalThis.crypto?.randomUUID?.() ?? `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

/** Abre una app de otra neurona. Cada aparato presta una ventana a la vez: la anterior de ese aparato se cierra. */
export function abrirAppRemota(v: Omit<VentanaRemotaAbierta, "id">): string {
  const id = idNuevo();
  poner([...abiertas.filter((x) => x.destino !== v.destino), { ...v, id }]);
  return id;
}

export function cerrarVentanaRemota(id: string): void {
  if (abiertas.some((v) => v.id === id)) poner(abiertas.filter((v) => v.id !== id));
}
