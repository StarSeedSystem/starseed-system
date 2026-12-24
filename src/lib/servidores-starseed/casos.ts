/**
 * Para qué sirve cada capa de pago (SEM1224 · architecture/servidores-starseed-semillas-1223.md §8). Cada uso dice primero
 * cómo hacerlo gratis; las capas son opcionales, se encienden una a una y lo elegido viaja con la cuenta. Elegir aquí no
 * contrata ni gasta nada.
 */
import type { TarifaNodo } from "./cuenta";
import { ajusteDeCuenta, esObjeto } from "./guardado";
import { HORAS_MES, TARIFA_EJEMPLO, redondear } from "./tarifas";

export type CapaId = "almacen" | "copias" | "neurona" | "siempre" | "ia" | "salida" | "vpn" | "gpu";
export interface Capa {
  id: CapaId; nombre: string; que: string; min: number; max: number; paso: number; unidad: string;
  /** Los nodos de prueba ya la ofrecen. */
  lista: boolean;
}
export const CAPAS: Record<CapaId, Capa> = {
  almacen: { id: "almacen", nombre: "Almacén", que: "Sitio para tus cerebros, copias y archivos.", min: 1, max: 1000, paso: 1, unidad: "GB", lista: true },
  copias: { id: "copias", nombre: "Copias en otros servidores", que: "Repite el almacén en otro lugar por si un servidor falla.", min: 1, max: 2, paso: 1, unidad: "extra", lista: false },
  neurona: { id: "neurona", nombre: "Neurona o programa por horas", que: "Medio procesador y 512 MB, encendidos solo mientras los usas.", min: 10, max: HORAS_MES, paso: 10, unidad: "h", lista: true },
  siempre: { id: "siempre", nombre: "Nodo siempre encendido", que: "Un cuarto de procesador y 128 MB, todo el mes. Cada uno atiende un servicio.", min: 1, max: 4, paso: 1, unidad: "nodos", lista: true },
  ia: { id: "ia", nombre: "IA en el servidor", que: "Modelos abiertos que responden sin gastar tu aparato.", min: 10, max: 5000, paso: 10, unidad: "mil tokens", lista: true },
  salida: { id: "salida", nombre: "Datos que salen", que: "Lo que otras personas descargan o ven desde el servidor.", min: 1, max: 1000, paso: 1, unidad: "GB", lista: true },
  vpn: { id: "vpn", nombre: "VPN del nodo", que: "Salir a internet por el servidor.", min: 1, max: 500, paso: 1, unidad: "GB", lista: false },
  gpu: { id: "gpu", nombre: "GPU por horas", que: "Vídeo, 3D y modelos grandes en una tarjeta de 24 GB.", min: 1, max: 200, paso: 1, unidad: "h", lista: false },
};

export interface Caso {
  id: string; titulo: string;
  /** Cómo se hace sin pagar: siempre va primero. */
  gratis: string;
  /** Cuándo compensa la capa. */
  cuando: string;
  /** Capas propuestas con su cantidad; las que no están empiezan apagadas. */
  sugeridas: Partial<Record<CapaId, number>>;
  /** Las demás que tienen sentido en este uso. */
  otras: readonly CapaId[];
  ir: { ruta: string; texto: string };
}
const LUGARES = "/servidores-starseed?pestana=lugares", SERVIDOR = "/servidores-starseed?pestana=servidor";

export const CASOS: readonly Caso[] = [
  { id: "respaldo", titulo: "Respaldo de un cerebro", gratis: "Otra neurona tuya, una memoria USB o tu Google Drive.", cuando: "Si quieres una copia fuera de casa que se actualice sola.", sugeridas: { almacen: 5 }, otras: ["copias"], ir: { ruta: LUGARES, texto: "Elegir el cerebro" } },
  { id: "vivo", titulo: "Cerebro vivo en la nube", gratis: "Tu cuenta StarSeed ya lo lleva a todos tus aparatos.", cuando: "Si quieres que siga disponible y editable en el servidor aunque tus aparatos estén apagados.", sugeridas: { almacen: 20, salida: 5 }, otras: ["copias", "neurona", "ia"], ir: { ruta: LUGARES, texto: "Elegir el cerebro" } },
  { id: "comunidad", titulo: "Cerebro o página de una comunidad", gratis: "Los aparatos de sus miembros lo comparten por la malla.", cuando: "Si debe leerse aunque nadie del grupo esté conectado.", sugeridas: { almacen: 50, salida: 20 }, otras: ["copias", "siempre", "ia"], ir: { ruta: LUGARES, texto: "Elegir el cerebro" } },
  { id: "neurona", titulo: "Neurona siempre disponible", gratis: "Un aparato tuyo encendido, aunque sea viejo.", cuando: "Si no puedes dejar ninguno encendido o quieres probar programas aparte.", sugeridas: { neurona: 120, almacen: 5 }, otras: ["ia", "salida", "gpu"], ir: { ruta: LUGARES, texto: "Elegir la neurona" } },
  { id: "llamadas", titulo: "Llamadas y estaciones de grupo", gratis: "La malla conecta los aparatos directamente.", cuando: "Si hay redes que bloquean la conexión directa y hace falta un punto de encuentro.", sugeridas: { siempre: 1, salida: 10 }, otras: ["almacen"], ir: { ruta: LUGARES, texto: "Preparar un nodo" } },
  { id: "agentes", titulo: "Agentes y Genesis con el aparato apagado", gratis: "Tus neuronas y sus modelos locales.", cuando: "Si el trabajo dura horas o tu aparato no puede con el modelo.", sugeridas: { neurona: 200, ia: 500, almacen: 5 }, otras: ["gpu", "salida"], ir: { ruta: SERVIDOR, texto: "Crear una neurona virtual" } },
  { id: "web", titulo: "Publicar una web o un programa", gratis: "Una página pública de StarSeed o tu propio servidor.", cuando: "Si quieres una dirección propia que no dependa de tu aparato.", sugeridas: { siempre: 1, salida: 10 }, otras: ["almacen", "neurona"], ir: { ruta: SERVIDOR, texto: "Crear un contenedor" } },
  { id: "video", titulo: "Vídeo, 3D y modelos grandes", gratis: "Tu aparato, más despacio, o varios repartidos por la malla.", cuando: "Si tienes prisa o te falta una tarjeta gráfica.", sugeridas: { gpu: 10, almacen: 50 }, otras: ["copias", "salida"], ir: { ruta: "/servidores-starseed?pestana=simulador", texto: "Ver el simulador" } },
  { id: "vpn", titulo: "Salir a internet por un nodo", gratis: "Tu propio servidor WireGuard o el de alguien que te invite.", cuando: "Si usas redes en las que no confías.", sugeridas: { vpn: 20 }, otras: [], ir: { ruta: "/senales", texto: "Abrir Señales" } },
];
export const casoPorId = (id: string | null | undefined): Caso | undefined => CASOS.find((c) => c.id === id);

export type Eleccion = Partial<Record<CapaId, number>>;
type Precios = Pick<TarifaNodo, "almacenGbMes" | "discoGbMes" | "vcpuHora" | "ramGbHora" | "salidaGb" | "iaMilTokens" | "vpnGb">;
/** Los mismos promedios de prueba del simulador; IA y VPN siguen como en la primera tarifa. */
export const PRECIOS_EJEMPLO: Precios = { ...TARIFA_EJEMPLO, iaMilTokens: 0.2, vpnGb: 2 };

export const acotar = (id: CapaId, n: number): number => {
  const { min, max } = CAPAS[id];
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : min;
};

/** PURA. Semillas al mes de una capa. */
export function costeCapa(id: CapaId, e: Eleccion, t: Precios = PRECIOS_EJEMPLO): number {
  const n = e[id];
  if (!n) return 0;
  const maquina = (vcpu: number, ramGb: number, horas: number, discoGb: number) => (vcpu * t.vcpuHora + ramGb * t.ramGbHora) * horas + discoGb * t.discoGbMes;
  const c = {
    almacen: () => n * t.almacenGbMes, copias: () => n * (e.almacen ?? 0) * t.almacenGbMes,
    neurona: () => maquina(0.5, 0.5, n, 1), siempre: () => n * maquina(0.25, 0.125, HORAS_MES, 0.1),
    ia: () => n * t.iaMilTokens, salida: () => n * t.salidaGb, vpn: () => n * t.vpnGb, gpu: () => n * TARIFA_EJEMPLO.gpuHora["24"],
  }[id]();
  return redondear(c);
}
export const costeCaso = (e: Eleccion, t?: Precios): number => redondear((Object.keys(e) as CapaId[]).reduce((s, id) => s + costeCapa(id, e, t), 0));

const CASOS_KEY = "starseed.servidores.casos.v1";
/** PURA. Solo entran usos y capas que existen, dentro de sus límites. */
export function normalizarCasos(x: unknown): Record<string, Eleccion> {
  const r: Record<string, Eleccion> = {};
  if (!esObjeto(x)) return r;
  for (const caso of CASOS) {
    const e = x[caso.id];
    if (!esObjeto(e)) continue;
    r[caso.id] = Object.fromEntries((Object.keys(CAPAS) as CapaId[]).filter((id) => typeof e[id] === "number").map((id) => [id, acotar(id, e[id] as number)]));
  }
  return r;
}
const guardado = ajusteDeCuenta(CASOS_KEY, "starseed:servidores-casos", normalizarCasos);
export const useCasos = guardado.useValor;
/** `null` vuelve a lo sugerido. */
export function ponerCaso(id: string, e: Eleccion | null): void {
  const { [id]: _antes, ...resto } = guardado.leer();
  guardado.guardar(e ? { ...resto, [id]: e } : resto);
}
