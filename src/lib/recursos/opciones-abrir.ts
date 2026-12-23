// Menú «Abrir en…»: qué opciones hay para abrir una app en la red y por qué
// (contrato architecture/apps-en-la-malla.md §5 y §12 · Ola 1017A, tarea O).
// (UNI1223A) Quién decide es UNO: `comoAbrir` de `modos-app.ts`. Aquí solo se listan los sitios
// posibles, cuál es el recomendado y por qué no sirve el que no sirve.
// Puro: sin node:*, sin red, sin disco y sin reloj exterior (los topes de horario
// los valida la oferta con su `t` inyectado).

import type { ModoEjecucion } from "../../components/dashboard/apps/launcher-types";
import type { ResultadoPlanificacion } from "./bolsa";
import { comoAbrir, type AppApertura } from "./modos-app";
import { capacidadPrestable, type OfertaNeurona } from "./oferta";

/** Lo que el catálogo cuenta de la app: lo mismo que mira `comoAbrir`, más su nombre. */
export interface AppAbrir extends AppApertura {
  nombre: string;
}

/** Una opción del menú: adonde, cómo y por qué (§12: «Abrir en…» con el motivo). */
export interface OpcionAbrir {
  etiqueta: string;
  modo: ModoEjecucion;
  destino: string;
  motivo: string;
  disponible: boolean;
  /** La que elegiría `comoAbrir`. */
  recomendada: boolean;
}

/** La oferta presta capacidad de verdad (tras topes, batería y uso del dueño). */
function prestaCapacidad(oferta: OfertaNeurona): boolean {
  const prestable = capacidadPrestable(oferta);
  return prestable.computo.nucleos > 0 || prestable.computo.motores.length > 0;
}

/** Por qué esta oferta no puede servir la app ahora (motivo legible para el menú). */
function razonDeNoPrestar(oferta: OfertaNeurona): string {
  if (oferta.presta.topes.soloCargando && !oferta.energia.cargando) return "solo presta cargando y ahora no carga";
  if (oferta.energia.enUso) return "su dueño está usando la neurona";
  const { bateriaPct, cargando } = oferta.energia;
  if (bateriaPct !== undefined && bateriaPct < 20 && !cargando) return "la batería está baja y sin cargador";
  if (oferta.presta.topes.horas) return "está fuera del horario prestado";
  return "no presta cómputo en este momento";
}

/** Orden determinista: los servidores del grupo primero, luego neuronas por id. */
function ordenOfertas(a: OfertaNeurona, b: OfertaNeurona): number {
  const rango = (o: OfertaNeurona): number => (o.medio === "servidor" ? 0 : 1);
  return rango(a) - rango(b) || a.nodoId.localeCompare(b.nodoId);
}

/** Opciones del menú «Abrir en…» (§12): primero «Aquí» (regla del suelo), luego la red. */
export function opcionesAbrir(
  app: AppAbrir,
  ofertasVisibles: OfertaNeurona[],
  propia: OfertaNeurona,
  { plan = { porParte: {} }, nombreDe = (id: string) => id }: { plan?: ResultadoPlanificacion; nombreDe?: (nodoId: string) => string } = {},
): OpcionAbrir[] {
  const elegida = comoAbrir(app, propia, plan);
  // «Aquí» es lo que se haría sin mandar la ventana a otra neurona.
  const aqui = elegida.modo === "transmitida" ? comoAbrir(app, propia, { porParte: { ...plan.porParte, ventana: [] } }) : elegida;
  const opciones: OpcionAbrir[] = [
    { etiqueta: "Aquí", modo: aqui.modo, destino: propia.nodoId, motivo: aqui.motivo, disponible: true, recomendada: elegida.modo !== "transmitida" },
  ];
  const conLaApp = ofertasVisibles.filter((o) => o.nodoId !== propia.nodoId && o.apps.some((a) => a.id === app.id)).sort(ordenOfertas);
  for (const oferta of conLaApp) {
    const disponible = prestaCapacidad(oferta);
    const nombre = nombreDe(oferta.nodoId);
    opciones.push({
      etiqueta: oferta.medio === "servidor" ? "En el servidor del grupo" : `En ${nombre}`,
      modo: "transmitida",
      destino: oferta.nodoId,
      motivo: disponible
        ? `Corre en ${nombre} y aquí ves su ventana. Allí hay que aceptar.`
        : `${nombre} no presta ahora: ${razonDeNoPrestar(oferta)}`,
      disponible,
      recomendada: elegida.modo === "transmitida" && elegida.destino === oferta.nodoId,
    });
  }
  return opciones;
}
