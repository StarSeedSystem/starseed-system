/**
 * Imágenes locales de Astraura · PLAN DE GENERACIÓN POR CAPAS (IMG1011). Contrato: architecture/astraura-imagenes.md §3–§4.
 *
 * Cada petición de imagen (chat, agente, bot, Protomolécula, referencia para 3D) se reparte en VARIAS
 * opciones a la vez, de lo más cercano a lo más lejano: tu propio aparato › la pestaña (WebGPU) › otra
 * neurona tuya › una neurona de tu grupo o comunidad en la malla › la web gratis › un servicio de pago.
 * Se prefiere variedad de modelos (comparar es elegir mejor) y, si no hay más, semillas distintas del
 * mejor. Nunca: un modelo que no cabe, uno no comercial para uso comercial, ni sacar una imagen de
 * referencia de tu aparato sin permiso. PURO: las semillas las da quien llama.
 */
import type { UsoLicencia } from "@/lib/avatares/adn/adn";
import { MODELO_IMAGEN_PREDETERMINADO, MODELOS_IMAGEN, memoriaNecesaria, type CapacidadImg, type ModeloImagen, type MotorImg } from "./modelos";
import { MODELOS_DISENO, elegirModeloAmpliar, type TipoAmpliar } from "./modelos-diseno";
import { preferenciasEfectivas, type CapasPrefs, type Contexto } from "../modelos/preferencias-capas";
import { esEspacioActivo, infoEspacio } from "./adaptadores/espacios-imagen";

export const CAPAS_IMG = ["dispositivo", "navegador", "neurona", "malla", "espacio", "web-gratis", "externo"] as const;
export type CapaImg = (typeof CAPAS_IMG)[number];
export type Cuantizacion = "nativa" | "q8" | "q4";

export interface NeuronaImg {
  id: string;
  capa: "dispositivo" | "navegador" | "neurona" | "malla";
  gpu: "nvidia" | "apple" | "amd" | "ninguna";
  /** Memoria de la GPU dedicada (null si no hay o es memoria unificada de Mac). */
  vramGB: number | null;
  /** RAM libre AHORA (en una Mac es también la memoria de la GPU). */
  ramLibreGB: number;
  motores: readonly MotorImg[];
  instalados: readonly string[];
  ocupada: boolean;
  /** Pico de memoria medido por el instalador para cada modelo (GB). */
  medidas?: Readonly<Record<string, number>>;
}

export interface PeticionImagen {
  opciones: number;
  prioridad: "calidad" | "rapidez";
  comercial: boolean;
  necesita: readonly CapacidadImg[];
  /** Lleva imagen de referencia (editar, variar, guiar un 3D). */
  conReferencia: boolean;
  /** La persona permitió sacar la petición de sus neuronas (web gratis o servicio externo). */
  permisoRemoto: boolean;
  permitirDePago: boolean;
  /** Modelos con Space público que la persona puede usar ahora (permiso dado y cuota del día sin agotar). */
  espacios?: readonly string[];
  /** Tipo de imagen a ampliar (para elegir modelo Upscayl adecuado). */
  tipoAmpliar?: TipoAmpliar;
}

export interface OpcionImagen { capa: CapaImg; neuronaId?: string; modelo: ModeloImagen | null; modeloAmpliar?: string; motor: MotorImg | "espacio-hf" | "pollinations" | "externo" | "upscayl"; cuantizacion: Cuantizacion; semilla: number; motivo: string }
export interface PlanImagen { opciones: OpcionImagen[]; descartes: string[] }

const ORDEN_CAPA: Record<CapaImg, number> = { dispositivo: 0, navegador: 1, neurona: 2, malla: 3, espacio: 4, "web-gratis": 5, externo: 6 };
const ORDEN_USO: Record<UsoLicencia, number> = { libre: 0, atribucion: 1, condicionado: 2, "restringido-region": 3, "no-comercial": 4 };
const ORDEN_GAMA = { alta: 0, media: 1, entrada: 2, navegador: 3 } as const;
/** Motores que solo funcionan con CUDA. */
const SOLO_CUDA: ReadonlySet<MotorImg> = new Set<MotorImg>(["ming-image"]);

/** ¿Correría en la GPU (dedicada o de Mac) y no en CPU, donde tarda minutos? */
export function enGpu(m: ModeloImagen, n: NeuronaImg): boolean { return n.gpu !== "ninguna" && cabe(m, n.gpu === "apple" ? n : { ...n, ramLibreGB: 0 }).ok; }
/** Por qué el motor predeterminado no está en el plan y qué hacer. null si ya participa o si no sirve para esta petición. */
function avisoPredeterminado(modelos: readonly ModeloImagen[], neuronas: readonly NeuronaImg[]): string | null {
  const m = modelos.find((x) => x.id === MODELO_IMAGEN_PREDETERMINADO);
  if (!m || neuronas.some((n) => n.instalados.includes(m.id))) return null;
  const apta = neuronas.find((n) => n.capa !== "malla" && enGpu(m, n));
  return apta ? `${m.nombre}: cabe en ${apta.id} pero no está instalado. Instálalo desde Habilidades o búscalo en Recursos de IA; antes de descargar se dice cuánto ocupa.` : `${m.nombre}: ningún aparato tuyo con el servicio de imágenes encendido puede con él (pide una GPU de ~${m.vramGB} GB, o menos si va cuantizado). Enciende ese servicio en un equipo o servidor propio con GPU y se usará desde aquí.`;
}
/** Se pidió un diseño (texto legible o transparencia) y nadie tiene el modelo de diseño: qué hace falta para usarlo. */
function avisosDiseno(p: PeticionImagen, modelos: readonly ModeloImagen[], neuronas: readonly NeuronaImg[]): string[] {
  if (!p.necesita.includes("texto-legible") && !p.necesita.includes("transparencia")) return [];
  return modelos.filter((m) => m.motores.every((x) => SOLO_CUDA.has(x)) && !neuronas.some((n) => n.instalados.includes(m.id))).map((m) => `${m.nombre}: ningún aparato tuyo lo tiene en marcha. Pide un equipo o servidor propio con GPU NVIDIA de ~${m.vramGB} GB; desde ahí se usa en todos tus aparatos. Nada se descarga solo. Más información: ${m.codigo}`);
}
/** ¿Cabe este modelo en esta neurona, con qué motor y qué cuantización? GPU dedicada primero; si no, CPU/memoria unificada. */
export function cabe(m: ModeloImagen, n: NeuronaImg): { ok: boolean; motor?: MotorImg; cuantizacion?: Cuantizacion; motivo: string } {
  if (n.gpu !== "nvidia" && m.motores.every((x) => SOLO_CUDA.has(x))) return { ok: false, motivo: `${m.nombre}: solo corre en una GPU NVIDIA (CUDA) y ${n.id} no la tiene.` };
  const motores = m.motores.filter((x) => n.motores.includes(x));
  if (!motores.length) return { ok: false, motivo: `${m.nombre}: esta neurona no tiene ${m.motores.join(" ni ")}.` };
  const sdcpp = motores.includes("sdcpp");
  if (n.capa === "navegador") return motores.includes("onnx-web") && n.ramLibreGB >= m.ramGB ? { ok: true, motor: "onnx-web", cuantizacion: "nativa", motivo: "En la pestaña con WebGPU." } : { ok: false, motivo: `${m.nombre}: no corre en la pestaña.` };
  const nativos = motores.filter((x) => x !== "onnx-web");
  if (!nativos.length) return { ok: false, motivo: `${m.nombre}: solo corre en la pestaña del navegador.` };
  if (n.gpu === "nvidia" || n.gpu === "amd") { const v = n.vramGB ?? 0, need = memoriaNecesaria(m, "gpu", n.medidas?.[m.id]), motor = nativos[0]; if (v >= need) return { ok: true, motor, cuantizacion: "nativa", motivo: `Cabe en ${v} GB de la GPU.` }; if (sdcpp && v >= need * 0.6) return { ok: true, motor: "sdcpp", cuantizacion: "q8", motivo: "Cabe cuantizado a 8 bits." }; if (sdcpp && v >= need * 0.35) return { ok: true, motor: "sdcpp", cuantizacion: "q4", motivo: "Cabe cuantizado a 4 bits." }; }
  if (sdcpp && m.ramGB > 0) { const need = memoriaNecesaria(m, "cpu", n.medidas?.[m.id]), r = n.ramLibreGB, donde = n.gpu === "apple" ? "en la memoria de la Mac (Metal)" : "en CPU (lento)"; if (r >= need) return { ok: true, motor: "sdcpp", cuantizacion: "q8", motivo: `Corre ${donde}.` }; if (r >= need * 0.6) return { ok: true, motor: "sdcpp", cuantizacion: "q4", motivo: `Corre ${donde}, a 4 bits.` }; }
  return { ok: false, motivo: `${m.nombre}: no cabe en ${n.id} (pide ~${m.vramGB} GB de GPU o ~${m.ramGB || "—"} GB de RAM).` };
}
function permitted(m: ModeloImagen, p: PeticionImagen): string | null {
  const contexto: Contexto = p.comercial ? "publico" : "personal"; preferenciasEfectivas({ sistema: "libre" }, contexto);
  if (p.comercial && m.uso === "no-comercial") return `${m.nombre}: su licencia no permite uso comercial.`;
  const falta = p.necesita.filter((c) => !m.capacidades.includes(c)); if (falta.length) return `${m.nombre}: no sabe ${falta.join(", ")}.`; return null;
}

/** El plan: hasta `opciones` resultados, de capas cercanas primero, con variedad de modelos. */
export function planImagen(p: PeticionImagen, neuronas: readonly NeuronaImg[], semillaBase: number, catalogo: readonly ModeloImagen[] = [...MODELOS_IMAGEN, ...MODELOS_DISENO]): PlanImagen {
  const descartes: string[] = [];
  const candidatas: Omit<OpcionImagen, "semilla">[] = [];
  const preferidas = new Set<Omit<OpcionImagen, "semilla">>();

  const esAmpliar = p.necesita.includes("ampliar");

  if (esAmpliar) {
    // Plan de amplificación: usa modelos Upscayl (motor "upscayl") en neuronas que lo tengan instalado.
    const tipo = p.tipoAmpliar ?? "foto";
    for (const n of neuronas) {
      if (n.ocupada) { descartes.push(`${n.id}: ocupada ahora.`); continue; }
      if (!n.motores.includes("upscayl")) { descartes.push(`${n.id}: no tiene el motor Upscayl (requiere GPU con Vulkan).`); continue; }
      const modeloAmpliar = elegirModeloAmpliar(n.instalados, tipo);
      if (!modeloAmpliar) { descartes.push(`${n.id}: no tiene ningún modelo Upscayl instalado para ${tipo === "foto" ? "fotos" : "dibujos"}.`); continue; }
      // Upscayl corre en GPU con Vulkan; no necesita cuantización.
      const opcion = { capa: n.capa, neuronaId: n.id, modelo: null as ModeloImagen | null, modeloAmpliar, motor: "upscayl" as const, cuantizacion: "nativa" as const, motivo: `Upscayl (${modeloAmpliar}) en ${n.id} (GPU Vulkan).` };
      candidatas.push(opcion);
    }
    if (candidatas.length === 0) {
      descartes.push("Ninguna neurona propia tiene Upscayl listo. Activa el servicio de imágenes en un equipo con GPU Vulkan o usa la malla.");
    }
    // No hay web gratis ni servicios de pago para ampliar por ahora (la imagen de referencia no sale de tus neuronas sin permiso).
    if (!p.permisoRemoto) {
      descartes.push("Ampliar requiere que tu imagen salga de tus neuronas; da tu permiso para usar la malla o un servicio externo.");
    }
  } else {
    // Plan de generación normal.
    const modelos = catalogo.filter((m) => {
      const d = permitted(m, p);
      if (d) descartes.push(d);
      return d === null;
    });
    for (const n of neuronas) {
      if (n.ocupada) { descartes.push(`${n.id}: ocupada ahora.`); continue; }
      for (const m of modelos) {
        if (!n.instalados.includes(m.id)) continue;
        const c = cabe(m, n);
        if (!c.ok) { descartes.push(c.motivo); continue; }
        const opcion = { capa: n.capa, neuronaId: n.id, modelo: m, motor: c.motor!, cuantizacion: c.cuantizacion!, motivo: c.motivo };
        candidatas.push(opcion);
        if (m.id === MODELO_IMAGEN_PREDETERMINADO && enGpu(m, n)) preferidas.add(opcion);
      }
    }
    const aviso = avisoPredeterminado(modelos, neuronas);
    if (aviso) descartes.push(aviso);
    descartes.push(...avisosDiseno(p, modelos, neuronas));
    const puedeSalir = !p.conReferencia || p.permisoRemoto;
    // Spaces públicos (GPU gratis con cuota de cada persona): el texto, o la referencia con permiso, sale a Hugging Face.
    for (const m of modelos) {
      if (!m.espacio || !p.espacios?.includes(m.id)) continue;
      if (!esEspacioActivo(m.espacio)) { descartes.push(`${m.nombre} en su Space: el Space ${m.espacio} no está activo o no está verificado.`); continue; }
      if (!puedeSalir) { descartes.push(`${m.nombre} en su Space: llevaría tu imagen fuera; hace falta tu permiso.`); continue; }
      candidatas.push({ capa: "espacio", modelo: m, motor: "espacio-hf", cuantizacion: "nativa", motivo: `Space público de ${m.nombre} (GPU gratis con tu cuota diaria).` });
    }
    if (puedeSalir && p.necesita.every((c) => c === "texto-a-imagen" || c === "rapido")) {
      candidatas.push({ capa: "web-gratis", modelo: null, motor: "pollinations", cuantizacion: "nativa", motivo: "Web gratis (Pollinations): el texto sale de tus neuronas." });
    } else if (!puedeSalir) descartes.push("Web gratis y servicios: llevan tu imagen de referencia fuera; hace falta tu permiso.");
    if (p.permitirDePago && p.permisoRemoto) {
      candidatas.push({ capa: "externo", modelo: null, motor: "externo", cuantizacion: "nativa", motivo: "Servicio de pago con tu clave." });
    }
  }

  const valor = (o: Omit<OpcionImagen, "semilla">) => {
    const m = o.modelo;
    const calidad = m ? (p.prioridad === "calidad" ? ORDEN_GAMA[m.gama] : m.pasos / 10) : (o.modeloAmpliar ? 0 : 9);
    // En la misma capa manda el predeterminado si corre en GPU; en CPU compite como los demás.
    return [ORDEN_CAPA[o.capa], preferidas.has(o) ? 0 : 1, m ? ORDEN_USO[m.uso] : 0, calidad, o.cuantizacion === "nativa" ? 0 : o.cuantizacion === "q8" ? 1 : 2];
  };
  candidatas.sort((a, b) => {
    const va = valor(a), vb = valor(b);
    for (let i = 0; i < va.length; i++) if (va[i] !== vb[i]) return va[i] - vb[i];
    return 0;
  });
  // Variedad: primero un modelo distinto por opción; luego se repiten los mejores con otra semilla.
  const elegidas: Omit<OpcionImagen, "semilla">[] = [];
  const vistos = new Set<string>();
  for (const c of candidatas) {
    const clave = c.modelo?.id ?? c.modeloAmpliar ?? c.motor;
    if (elegidas.length < p.opciones && !vistos.has(clave)) { elegidas.push(c); vistos.add(clave); }
  }
  for (let i = 0; elegidas.length < p.opciones && candidatas.length && i < p.opciones * 2; i++) elegidas.push(candidatas[i % candidatas.length]);
  return { opciones: elegidas.slice(0, Math.max(1, Math.min(8, p.opciones))).map((o, i) => ({ ...o, semilla: semillaBase + i })), descartes };
}
