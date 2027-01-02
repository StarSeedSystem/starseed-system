/**
 * «Rig automático» · qué se hace y dónde (UniRig en el taller 3D). Contrato: architecture/astraura-avatares-3d.md §4.
 * Lo usa `components/avatares/rig-automatico.tsx`; el envío al taller es el de `adaptadores/taller-cliente.ts`.
 */
import type { PlanAvatar } from "./adn/canalizacion";
import { capacidadesDe } from "./adn/optimizacion";
import type { NeuronaTaller } from "./adaptadores/reparto-taller";
import { planDelTaller, type CapacidadesTaller3D } from "./adaptadores/taller-cliente";

const PESOS = "https://huggingface.co/api/models/VAST-AI/UniRig?blobs=true";

/** El plan de solo riggear: lo demás se salta para no cambiar la malla de la persona. */
export function planDeRig(caps: CapacidadesTaller3D): PlanAvatar {
  const plan = planDelTaller({ partida: "malla", esqueleto: "libre", region: null, comercial: false, permitirDePago: false }, caps);
  return { ...plan, pasos: plan.pasos.map((p) => (p.etapa === "remallar" ? { ...p, motor: null, saltada: true, motivo: "Se conserva tu malla.", descartes: [] } : p)) };
}

/** Qué otra neurona podría, en palabras (null = no se pudo leer el registro). */
export function otraNeurona(neuronas: readonly NeuronaTaller[] | null): string {
  if (!neuronas) return "No se pudo leer qué otros equipos tienes en la red.";
  const n = neuronas.filter((x) => x.viva && x.hierro && capacidadesDe(x.hierro).includes("cuda-8gb")).sort((a, b) => a.carga - b.carga)[0];
  return n ? `El equipo «${n.id}» de tu red sí tiene la tarjeta gráfica necesaria: abre StarSeed OS en él y usa allí este botón; el resultado llega a tu Biblioteca.`
    : "Ningún equipo encendido de tu red tiene una tarjeta gráfica NVIDIA de 8 GB o más. Cuando sumes uno con el taller 3D instalado, podrás usarlo.";
}

/** Cuánto ocupan los modelos de UniRig, preguntado a Hugging Face (null si no contesta: no se inventa). */
export async function gigasDeLosModelos(): Promise<number | null> {
  try {
    const j = (await (await fetch(PESOS)).json()) as { siblings?: { rfilename: string; size?: number }[] };
    const bytes = (j.siblings ?? []).filter((f) => f.rfilename.endsWith("model.ckpt")).reduce((s, f) => s + (f.size ?? 0), 0);
    return bytes > 0 ? bytes / 1e9 : null;
  } catch { return null; }
}
