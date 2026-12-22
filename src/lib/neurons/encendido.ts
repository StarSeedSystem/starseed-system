/*
 * «Encenderse solo tras un corte de luz» (ENC1222A) — lógica pura del panel.
 * Contrato: architecture/encendido-tras-corte.md. Lo que mide Rust (`encendido.rs`) se traduce aquí a
 * frases y pasos. Nunca se da por hecho lo que solo puede hacer la persona: se dice.
 */

export type ClaseEquipo = "mac-escritorio" | "mac-portatil" | "linux" | "windows" | "android";

export interface EstadoEncendido {
  clase: ClaseEquipo;
  automatico: boolean;
  activo: boolean;
  placa: string;
  sesionSola: boolean | null;
  discoCifrado: boolean | null;
  /** StarSeed OS se abre a la vista al encender. `null` = no se sabe. */
  abre: boolean | null;
  faltaSuperposicion: boolean;
}

export interface VistaEncendido {
  titulo: string;
  resumen: string;
  /** Lo que queda por hacer a mano, en orden. Vacío = nada. */
  pasos: string[];
  /** Texto del interruptor; `null` = aquí la app no puede cambiar nada. */
  interruptor: string | null;
}

const CLASES: readonly ClaseEquipo[] = ["mac-escritorio", "mac-portatil", "linux", "windows", "android"];
const siNo = (v: unknown): boolean | null => (typeof v === "boolean" ? v : null);

/** Normaliza lo que manda Rust. `null` = una app anterior que todavía no lo trae. */
export function normalizarEncendido(r: unknown): EstadoEncendido | null {
  const e = r as Record<string, unknown> | null | undefined;
  if (!e || !CLASES.includes(e.clase as ClaseEquipo)) return null;
  return {
    clase: e.clase as ClaseEquipo,
    automatico: e.automatico === true,
    activo: e.activo === true,
    placa: typeof e.placa === "string" ? e.placa : "",
    sesionSola: siNo(e.sesion_sola),
    discoCifrado: siNo(e.disco_cifrado),
    abre: siNo(e.abre),
    faltaSuperposicion: e.falta_superposicion === true,
  };
}

const TITULO = "Encenderse solo tras un corte de luz";
const PASO_BIOS =
  "Al encender el equipo pulsa Supr o F2 para entrar en la BIOS, busca «Restore on AC Power Loss» (o «After Power Failure») y ponlo en «Power On». Es lo que hace que la placa arranque sin el botón.";
const PASO_FILEVAULT =
  "Este Mac tiene el disco cifrado (FileVault): al encenderse se queda en la pantalla de la contraseña y StarSeed OS no se abre hasta que la escribas. Es una protección; para que entre solo habría que quitarla en Ajustes del Sistema › Privacidad y seguridad › FileVault.";
const PASO_SESION_MAC =
  "Para que entre sin contraseña: Ajustes del Sistema › Usuarios y grupos › «Iniciar sesión automáticamente como» › tu usuario.";

export function vistaEncendido(e: EstadoEncendido): VistaEncendido {
  const pasos: string[] = [];
  switch (e.clase) {
    case "linux": {
      if (e.activo) {
        if (e.placa === "firmware") pasos.push(PASO_BIOS);
        if (e.placa === "sin-comprobar") pasos.push("Este modelo de Mac todavía no está comprobado y no se ha tocado su placa: tras un corte habrá que pulsar el botón.");
        if (e.placa === "fallo" || e.placa === "") pasos.push("La placa no aceptó el cambio: tras un corte habrá que pulsar el botón. Vuelve a activarlo para reintentar.");
        if (e.sesionSola === false) pasos.push("La sesión no entra sola: actívalo en los ajustes de usuarios de tu escritorio, en «Inicio de sesión automático».");
      }
      return {
        titulo: TITULO,
        resumen: !e.activo
          ? "Al volver la corriente, el equipo se enciende, entra en tu sesión y abre StarSeed OS a la vista. La sesión entrará sin contraseña."
          : pasos.length === 0
            ? "Puesto: al volver la corriente se enciende, entra en tu sesión y abre StarSeed OS."
            : "Puesto, pero falta algo que la app no puede cambiar:",
        pasos,
        interruptor: "Encenderse al volver la corriente",
      };
    }
    case "mac-escritorio":
      if (e.discoCifrado) pasos.push(PASO_FILEVAULT);
      else if (e.sesionSola === false) pasos.push(PASO_SESION_MAC);
      return {
        titulo: TITULO,
        resumen: e.activo ? "Puesto: este Mac arranca solo al volver la corriente." : "Este Mac puede arrancar solo al volver la corriente.",
        pasos,
        interruptor: "Arrancar al volver la corriente",
      };
    case "mac-portatil":
      if (e.discoCifrado) pasos.push(PASO_FILEVAULT);
      else if (e.sesionSola === false) pasos.push(PASO_SESION_MAC);
      return {
        titulo: TITULO,
        resumen: "Este Mac tiene batería: un corte normal no lo apaga. Si llega a agotarse, un portátil con chip de Apple se enciende al volver la corriente.",
        pasos,
        interruptor: null,
      };
    case "windows":
      return {
        titulo: TITULO,
        resumen: "En un PC esto se activa en la BIOS; ninguna app puede hacerlo por ti.",
        pasos: [PASO_BIOS, "Para que entre en tu sesión: Configuración › Cuentas › Opciones de inicio de sesión. StarSeed OS se abre al entrar si «Arranque con el sistema» está puesto."],
        interruptor: null,
      };
    case "android":
      if (e.abre && e.faltaSuperposicion) pasos.push("Concede «Mostrar sobre otras apps» en esta misma lista: sin él Android no deja que StarSeed OS se abra solo.");
      pasos.push("Si el aparato tiene PIN, StarSeed OS se abre después de desbloquearlo la primera vez.");
      return {
        titulo: "Abrir StarSeed OS al encender el aparato",
        resumen: "La batería cubre los cortes de luz. Si el aparato llega a apagarse del todo, Android no deja que una app lo encienda: hay que pulsar el botón. Al encender, StarSeed OS se abre solo.",
        pasos,
        interruptor: null,
      };
  }
}
