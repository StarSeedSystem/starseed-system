import type { classifyTask, estimateDifficulty } from "@/ai/astraura/router";
import { sesgoNivelador, type PreferenciaCapas } from "@/lib/astraura/capas-conciencia";
import { profundidadNeedle, type Capa, ORDEN_POR_CAPA } from "./catalogo";
import { ordenarPorMedidas, type MedidaNeurona } from "./medidas";

type Tarea = ReturnType<typeof classifyTask>["kind"];
type Dificultad = ReturnType<typeof estimateDifficulty>;
export type DondeCapa = "local" | "par" | "servidor-starseed" | "servidor-propio" | "api-gratis";
export interface PerfilPlanificador {
  medio: "web" | "pwa" | "nativo" | "servidor";
  conexion: "sin" | "lenta" | "rapida";
  webgpu?: boolean; ramMb: number; bateriaPct?: number | null;
  saveData?: boolean; visible?: boolean;
}
export interface PresupuestoCapas { discoMb: number; ramMb: number; }
export interface CapaInstalada { id: string; capa: Capa; sha256: string; ramMinMb?: number; profundidad?: number; }
export interface NodoCapas {
  id: string;
  tipo: Exclude<DondeCapa, "local">;
  conectado: boolean;
  propio?: boolean;
  ambitos?: readonly string[];
  capas?: readonly CapaInstalada[];
  latenciaMs?: number;
}
export interface PasoPlan { modelo: string; donde: DondeCapa; nodo?: string; }
export interface PlanCapas extends PasoPlan {
  capa: Capa;
  profundidad?: number;
  respaldo: PasoPlan[];
  motivo: string;
}
export interface EntradaPlanificador {
  tarea: Tarea;
  dificultad: Dificultad;
  latenciaMs?: number;
  privacidad: "privada" | "ambito" | "publica";
  segundoPlano: boolean;
  ambito?: string;
  perfil: PerfilPlanificador;
  presupuesto: PresupuestoCapas;
  instaladas: readonly CapaInstalada[];
  nodos: readonly NodoCapas[];
  preferencias: PreferenciaCapas;
  /** Medidas observadas por neurona y modelo; si vienen, reordenan los candidatos. */
  medidas?: readonly MedidaNeurona[];
  /** Neurona contra la que se comparan las medidas (la misma que las registró). */
  neurona?: string;
}

const PROFUNDAS = new Set<Tarea>(["vision", "long", "training", "inference"]);
const RAZON = new Set<Tarea>(["code", "reasoning", "orchestration", "dag", "theory", "quantization"]);

function esServidorCapaz(perfil: PerfilPlanificador): boolean {
  return perfil.medio === "servidor" && perfil.ramMb >= 10240;
}

function capaPara(e: EntradaPlanificador): Capa {
  const fondo = e.segundoPlano || e.perfil.visible === false || e.perfil.saveData === true ||
    (e.perfil.bateriaPct != null && e.perfil.bateriaPct < 20);
  if (fondo || e.tarea === "fast" || e.tarea === "tools") return "reflejo";
  if (e.tarea === "embedding" || e.tarea === "rag") return "memoria";
  if ((RAZON.has(e.tarea) || e.dificultad >= 0.85) && esServidorCapaz(e.perfil)) return "profunda";
  if (PROFUNDAS.has(e.tarea) || e.dificultad >= 0.85) return "profunda";
  if (RAZON.has(e.tarea) || e.dificultad >= 0.55) return "razon";
  return "palabra";
}

function verificada(c: CapaInstalada): boolean {
  return /^[0-9a-f]{64}$/.test(c.sha256);
}

function modeloParaDispositivo(capa: Capa, perfil: PerfilPlanificador, instaladas: readonly CapaInstalada[]): string | null {
  const limiteRam = Math.min(perfil.ramMb, 16384);
  const candidatos = instaladas
    .filter((i) => i.capa === capa && verificada(i) && (i.ramMinMb ?? 0) <= limiteRam)
    .sort((a, b) => (a.ramMinMb ?? 0) - (b.ramMinMb ?? 0));

  if (candidatos.length === 0) return null;

  if (perfil.medio === "web" || perfil.medio === "pwa") {
    const onnx = candidatos.find((c) => c.id.includes("onnx"));
    if (onnx) return onnx.id;
    return candidatos[0].id;
  }

  if (perfil.medio === "servidor" && perfil.ramMb >= 10240) {
    const q2 = candidatos.find((c) => c.id.includes("q2_0"));
    if (q2) return q2.id;
    const ptq = candidatos.find((c) => c.id.includes("ptq1_0"));
    if (ptq) return ptq.id;
    return candidatos[candidatos.length - 1].id;
  }

  if (perfil.medio === "nativo") {
    if (perfil.ramMb >= 8192) {
      const r9 = candidatos.find((c) => c.id.includes("2-9b"));
      if (r9) return r9.id;
    }
    if (perfil.ramMb >= 4096) {
      const r4 = candidatos.find((c) => c.id.includes("2-4b"));
      if (r4) return r4.id;
    }
    const r2 = candidatos.find((c) => c.id.includes("2-2b"));
    if (r2) return r2.id;
  }

  return candidatos[0].id;
}

interface Candidato extends PasoPlan { puntos: number; capa?: CapaInstalada; }

export function planificar(entrada: EntradaPlanificador): PlanCapas {
  const capa = capaPara(entrada);
  const { preferencias: p, perfil } = entrada;
  const hayRed = perfil.conexion !== "sin";
  const fondo = entrada.segundoPlano || perfil.visible === false || perfil.saveData === true ||
    (perfil.bateriaPct != null && perfil.bateriaPct < 20);
  const orden = ORDEN_POR_CAPA[capa];
  const puntuarModelo = (id: string) => orden.includes(id) ? orden.length - orden.indexOf(id) : 0;
  const candidatos: Candidato[] = [];
  const limiteRam = Math.min(perfil.ramMb, entrada.presupuesto.ramMb);
  if (p.activo && p.capas.local) {
    const modeloPreferido = modeloParaDispositivo(capa, perfil, entrada.instaladas);
    for (const instalada of entrada.instaladas) {
      const webIncapaz = perfil.medio === "web" && capa !== "reflejo" && !perfil.webgpu;
      if (instalada.capa === capa && verificada(instalada) && !webIncapaz &&
          (instalada.ramMinMb ?? 0) <= limiteRam) {
        let bonus = 0;
        if (modeloPreferido && instalada.id === modeloPreferido) bonus = 15;
        candidatos.push({ modelo: instalada.id, donde: "local", capa: instalada,
          puntos: 30 + puntuarModelo(instalada.id) + bonus + sesgoNivelador(p, "astraura-158-local") });
      }
    }
  }
  if (hayRed) for (const nodo of entrada.nodos) {
    if (!nodo.conectado || (fondo && capa !== "reflejo")) continue;
    if (nodo.tipo === "par" && (!p.activo || !p.capas.mesh)) continue;
    if ((nodo.tipo === "servidor-starseed" || nodo.tipo === "servidor-propio") && (!p.activo || !p.capas.nube || (nodo.tipo === "servidor-starseed" && !p.capas.colectiva))) continue;
    if (entrada.privacidad === "ambito" && entrada.ambito && nodo.ambitos?.length &&
        !nodo.ambitos.includes(entrada.ambito) && !nodo.ambitos.includes("publico")) continue;
    const parPropio = nodo.tipo === "par" && (nodo.propio || nodo.ambitos?.some((a) => a === "propio" || a === "cuenta"));
    if (entrada.privacidad === "privada" && nodo.tipo !== "servidor-propio" && !parPropio) continue;
    const capas = nodo.capas?.filter((c) => c.capa === capa && verificada(c)) ?? [];
    if (nodo.tipo === "api-gratis" && entrada.privacidad !== "privada") {
      candidatos.push({ modelo: "enrutador-gratis", donde: nodo.tipo, nodo: nodo.id,
        puntos: 10 + sesgoNivelador(p, "openrouter") });
    }
    for (const disponible of capas) {
      let bonus = 0;
      if (perfil.medio === "nativo" && perfil.ramMb < 10240 && capa === "profunda" && nodo.tipo === "par" && disponible.id.includes("27b")) {
        bonus = 10;
      }
      candidatos.push({ modelo: disponible.id, donde: nodo.tipo, nodo: nodo.id,
        capa: disponible, puntos: 24 + puntuarModelo(disponible.id) + bonus - ((nodo.latenciaMs ?? 0) > (entrada.latenciaMs ?? Infinity) ? 8 : 0) });
    }
  }
  candidatos.sort((a, b) => b.puntos - a.puntos || a.modelo.localeCompare(b.modelo));
  const ordenados = entrada.medidas && entrada.neurona
    ? ordenarPorMedidas(candidatos, entrada.medidas, entrada.neurona)
    : candidatos;
  const elegido = ordenados[0];
  if (!elegido) return { capa, modelo: "ninguno", donde: "local", respaldo: [],
    motivo: "No hay una capa verificada permitida para este medio y privacidad." };
  const profundidad = capa === "reflejo"
    ? Math.min(elegido.capa?.profundidad ?? 20, profundidadNeedle(entrada.presupuesto.discoMb)) || undefined
    : undefined;
  return { capa, modelo: elegido.modelo, donde: elegido.donde, nodo: elegido.nodo, profundidad,
    respaldo: ordenados.slice(1, 5).map(({ modelo, donde, nodo }) => ({ modelo, donde, nodo })),
    motivo: `${fondo ? "Segundo plano" : "Reflejo previo"}; ${capa} en ${elegido.donde}, con privacidad ${entrada.privacidad}.` };
}