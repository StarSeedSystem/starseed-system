/**
 * internet-gratuito/eleccion-cuenta — «Aceptar los ajustes automáticos» de la guía de introducción (INT1222).
 * La elección es de la CUENTA y viaja con ella; quien la aplica es cada aparato con la app instalada, una sola vez y
 * sin pasar por encima de lo que la persona haya decidido en él. Los límites y los datos medidos siguen siendo locales.
 */
import { AVISOS_EVENT, estadoAviso, marcarAviso, olvidarAviso } from "@/lib/sync/avisos-cuenta";
import { CLAVE_INTERNET_GRATUITO, gratuitoActivo, leerGratuito, VERSION_TERMINOS } from "./ajustes";

/** Lleva la versión de los términos: si cambian, se vuelve a pedir. */
export const AVISO_AUTOMATICO = `internet-gratuito.auto.v${VERSION_TERMINOS}`;
/** En este aparato: «encendido» o «retirado» por la elección de la cuenta. Ausente = nunca lo tocó. */
export const CLAVE_POR_CUENTA = "starseed.internet-gratuito.por-cuenta.v1";

export type PorCuenta = "encendido" | "retirado" | null;
export type Paso = "encender" | "apagar" | "nada";

/** Lo que toca hacer aquí. Una decisión hecha a mano en este aparato manda sobre la de la cuenta. */
export function decidirEnAparato(e: { aceptado: boolean; activo: boolean; decidido: boolean; porCuenta: PorCuenta }): Paso {
  if (e.aceptado) return !e.activo && (!e.decidido || e.porCuenta === "retirado") ? "encender" : "nada";
  return e.activo && e.porCuenta === "encendido" ? "apagar" : "nada";
}

export const automaticoAceptado = (): boolean => estadoAviso(AVISO_AUTOMATICO).estado === "hecho";
export const aceptarAutomatico = (): void => marcarAviso(AVISO_AUTOMATICO, "hecho");
export const retirarAutomatico = (): void => olvidarAviso(AVISO_AUTOMATICO);

export async function aplicarEleccion(op: { nativo?: () => Promise<boolean>; avisar?: () => Promise<void> } = {}): Promise<Paso> {
  const paso = decidirEnAparato({
    aceptado: automaticoAceptado(),
    activo: gratuitoActivo(leerGratuito()),
    decidido: window.localStorage.getItem(CLAVE_INTERNET_GRATUITO) !== null,
    porCuenta: window.localStorage.getItem(CLAVE_POR_CUENTA) as PorCuenta,
  });
  if (paso === "nada") return paso;
  // El navegador no puede hacer de router: allí la elección solo se guarda en la cuenta.
  if (!(await (op.nativo ?? nativoPorDefecto)())) return "nada";
  const { activarInternetGratuito } = await import("@/lib/malla/puerta/servicio");
  if (!activarInternetGratuito(paso === "encender")) return "nada";
  window.localStorage.setItem(CLAVE_POR_CUENTA, paso === "encender" ? "encendido" : "retirado");
  if (paso === "encender") await (op.avisar ?? avisarEncendido)();
  return paso;
}

async function nativoPorDefecto(): Promise<boolean> {
  const { postLocalPorDefecto, puertaLocalDisponible } = await import("@/lib/malla/puerta/puente-local");
  return puertaLocalDisponible(postLocalPorDefecto());
}

async function avisarEncendido(): Promise<void> {
  const { notifyFromApp } = await import("@/lib/notifications/app-notify");
  notifyFromApp({
    appId: "senales", icon: "RadioTower", level: "info", popup: false, dedupeKey: AVISO_AUTOMATICO,
    title: "Internet gratuito encendido en este aparato",
    body: "Aceptaste los ajustes automáticos en tu cuenta. Puedes ver el límite de cada antena o apagarlo aquí cuando quieras.",
    actions: [{ label: "Ver o apagar", href: "/red-mesh" }],
  });
}

/** Espera a que lleguen las marcas de la cuenta y atiende los cambios que se hagan en otro aparato. */
export function iniciarEleccionCuenta(): () => void {
  let enCurso = Promise.resolve<unknown>(undefined);
  const mirar = () => {
    enCurso = enCurso.then(() => aplicarEleccion()).catch(() => { /* se reintenta en el próximo cambio o arranque */ });
  };
  const turno = setTimeout(mirar, 20_000);
  window.addEventListener(AVISOS_EVENT, mirar);
  return () => {
    clearTimeout(turno);
    window.removeEventListener(AVISOS_EVENT, mirar);
  };
}
