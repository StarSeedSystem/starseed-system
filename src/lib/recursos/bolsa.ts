// Bolsa pura (§4 apps-en-la-malla.md): empareja peticiones y ofertas con reglas deterministas. Sin red, sin disco ni procesos; la hora sale del `t` de la oferta.
import { OfertaNeurona, capacidadPrestable, ofertaVisiblePara } from "./oferta";

export type ClaseParte = "computo" | "bytes" | "ventana" | "relevo";
export interface NecesidadesParte { ramMb?: number; gpu?: boolean; motor?: string; appId?: string; volumen?: number; kbps?: number; }
export interface PartePeticion { clase: ClaseParte; necesita: NecesidadesParte; latenciaMaxMs?: number; }
export interface ContextoPeticion { tipo: "cuenta" | "grupo" | "comunidad" | "publicacion" | "estacion"; id: string; privado: boolean; }
/** `solicitanteId`: la neurona que va a usar el recurso. Las latencias de cada oferta se miran hacia ELLA. */
export interface PeticionBolsa { id: string; solicitanteId?: string; contexto: ContextoPeticion; partes: PartePeticion[]; }
export interface ResultadoParte { destino: string; fuentes?: string[]; enlace?: string; respaldo?: string; motivo: string; }
export interface SueloPlan { destino: "local" | "nube"; motivo: string; falta: string[]; }
export interface ResultadoPlanificacion { porParte: Record<string, ResultadoParte[]>; suelo?: SueloPlan; }
export interface ReglasBolsa { latenciaMaxMs?: number; permitirNubePublico?: boolean; umbralBateria?: number; }

interface Candidata { oferta: OfertaNeurona; prestable: OfertaNeurona; }
const UMBRAL_BATERIA = 20;

/** Regla 3: ni batería baja sin cargador, ni dueño usando el aparato a fondo. */
function energiaSirve(o: OfertaNeurona, umbral: number): boolean {
  if (o.energia.enUso) return false;
  if (o.energia.bateriaPct !== undefined && o.energia.bateriaPct < umbral && !o.energia.cargando) return false;
  return !(o.presta.topes.soloCargando && !o.energia.cargando);
}

/** Regla 1: lo privado no sale de la cuenta ni usa nube compartida. */
function privadaSirve(o: OfertaNeurona, id: string): boolean {
  return o.cuentaId === id && o.presta.cuenta && !(o.medio === "nube" && o.presta.publico);
}

/** Regla 4: cabe en lo que la neurona PRESTA, no en lo que tiene. */
function capacidadSirve(c: Candidata, parte: PartePeticion): boolean {
  const { prestable: p } = c;
  const n = parte.necesita;
  if (n.motor !== undefined && !p.computo.motores.includes(n.motor)) return false;
  if (n.appId !== undefined && !p.apps.some((a) => a.id === n.appId)) return false;
  switch (parte.clase) {
    case "computo": return p.computo.ramLibreMb >= (n.ramMb ?? 0) && (!n.gpu || p.computo.gpu);
    case "ventana": return p.computo.ramLibreMb >= (n.ramMb ?? 512) && (!n.gpu || p.computo.gpu);
    case "bytes": return p.almacen.prestaMb >= (n.volumen ?? 0);
    case "relevo": return (p.enlaces.subidaKbps ?? 0) >= (n.kbps ?? 1);
  }
}

/** Regla 5: propio primero, luego gratuito; empate por nodoId (determinista). */
function prioridad(o: OfertaNeurona, peticion: PeticionBolsa): number {
  const propia = peticion.contexto.tipo === "cuenta" && o.cuentaId === peticion.contexto.id ? 0 : 2;
  const gratis = !peticion.contexto.privado && o.presta.publico ? 0 : 1;
  return propia + gratis;
}

function faltaDe(parte: PartePeticion): string {
  const n = parte.necesita;
  const d: string[] = [];
  if (n.ramMb !== undefined) d.push(`RAM ${n.ramMb} MB`);
  if (n.gpu) d.push("GPU");
  if (n.motor !== undefined) d.push(`motor ${n.motor}`);
  if (n.appId !== undefined) d.push(`app ${n.appId}`);
  if (n.volumen !== undefined) d.push(`volumen ${n.volumen} MB`);
  if (n.kbps !== undefined) d.push(`subida ${n.kbps} kbps`);
  return `parte ${parte.clase}: ${d.length > 0 ? d.join(", ") : "recurso"}`;
}

/** Regla 6: reparte una parte aditiva (bytes, relevo o piezas de cómputo) entre varias fuentes. */
function ramificar(parte: PartePeticion, candidatas: Candidata[]): ResultadoParte | null {
  const clase = parte.clase;
  if (clase === "ventana" || parte.necesita.motor !== undefined || parte.necesita.appId !== undefined) return null;
  if (clase === "computo" && parte.necesita.gpu) return null;
  const objetivo = clase === "bytes" ? (parte.necesita.volumen ?? 0) : clase === "relevo" ? (parte.necesita.kbps ?? 1) : (parte.necesita.ramMb ?? 0);
  const aporte = (c: Candidata) => clase === "bytes" ? c.prestable.almacen.prestaMb : clase === "relevo" ? (c.prestable.enlaces.subidaKbps ?? 0) : c.prestable.computo.ramLibreMb;
  const fuentes: string[] = [];
  let suma = 0;
  for (const c of candidatas) {
    const valor = aporte(c);
    if (valor <= 0) continue;
    fuentes.push(c.oferta.nodoId);
    suma += valor;
    if (suma >= objetivo) break;
  }
  if (fuentes.length < 2 || suma < objetivo) return null;
  const primera = candidatas.find((c) => c.oferta.nodoId === fuentes[0]);
  return { destino: fuentes[0], fuentes, enlace: primera?.oferta.medio, motivo: `Reparto de ${parte.clase} en ${fuentes.length} fuentes hasta cubrir ${objetivo}.` };
}

export function planificar(peticion: PeticionBolsa, ofertas: OfertaNeurona[], reglas: ReglasBolsa = {}): ResultadoPlanificacion {
  const porParte: Record<string, ResultadoParte[]> = {};
  const faltas: string[] = [];
  const umbral = reglas.umbralBateria ?? UMBRAL_BATERIA;
  const grupos = peticion.contexto.tipo === "grupo" ? [peticion.contexto.id] : [];
  for (const parte of peticion.partes) {
    const latMax = parte.latenciaMaxMs ?? reglas.latenciaMaxMs;
    const candidatas: Candidata[] = [];
    for (const oferta of ofertas) {
      if (ofertaVisiblePara(oferta, { cuentaId: peticion.contexto.id, grupos }) === null) continue;
      if (peticion.contexto.privado && !privadaSirve(oferta, peticion.contexto.id)) continue;
      if (!energiaSirve(oferta, umbral)) continue;
      if (!peticion.contexto.privado && reglas.permitirNubePublico === false && oferta.medio === "nube" && oferta.presta.publico) continue;
      if (latMax !== undefined) {
        // Vale la latencia con quien pide, no con cualquier otra neurona; sin medida no se da por buena.
        const latencia = peticion.solicitanteId ? oferta.enlaces.latenciaMs?.[peticion.solicitanteId] : undefined;
        if (latencia === undefined || latencia > latMax) continue;
      }
      candidatas.push({ oferta, prestable: capacidadPrestable(oferta) });
    }
    candidatas.sort((a, b) => prioridad(a.oferta, peticion) - prioridad(b.oferta, peticion) || a.oferta.nodoId.localeCompare(b.oferta.nodoId));
    const aptas = candidatas.filter((c) => capacidadSirve(c, parte));
    const resultados: ResultadoParte[] = [];
    if (aptas.length > 0) {
      for (const c of aptas.slice(0, 3)) {
        resultados.push({ destino: c.oferta.nodoId, fuentes: [c.oferta.nodoId], enlace: c.oferta.medio, motivo: `La oferta de ${c.oferta.nodoId} (${c.oferta.medio}) cubre ${parte.clase} dentro de lo que presta.` });
      }
      if (resultados[0] !== undefined && aptas[1] !== undefined) resultados[0].respaldo = aptas[1].oferta.nodoId;
    } else {
      const repartida = ramificar(parte, candidatas);
      if (repartida !== null) resultados.push(repartida);
      else faltas.push(faltaDe(parte));
    }
    porParte[parte.clase] = resultados;
  }
  const resultado: ResultadoPlanificacion = { porParte };
  if (faltas.length > 0) resultado.suelo = { destino: "local", motivo: "No hay una sola neurona que cubra la petición; se abre en local o en la web.", falta: faltas };
  return resultado;
}
