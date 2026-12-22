/**
 * Máquina de estados de la introducción al control directo de Astraura (FGU1221B).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallCore/Onboarding.swift`.
 *
 * En StarSeed OS:
 *   · Astraura es la IA del orbe; la Protomolécula reparte el trabajo entre capas locales
 *     (BitNet 1.58, Needle WASM, Bonsai...) y neuronas de la malla P2P.
 *   · La puerta de privacidad es obligatoria: sin aceptar o elegir «solo local» no se sigue.
 *   · La puerta de permisos es suave: se puede saltar y queda marcada como pendiente.
 */

import { AjustesControlDirecto, FasePrimerUso } from "./perfil";

export type PasoGuiaControl =
  | "bienvenida"
  | "primera-mirada"
  | "capas"
  | "modos"
  | "seguridad"
  | "privacidad"
  | "permisos"
  | "voz"
  | "practica"
  | "final";

export interface EstadoGuiaControl {
  paso: PasoGuiaControl;
  privacidadAceptada: boolean;
  soloLocal: boolean;
  permisosPendientes: string[];
  fasePrimerUso: FasePrimerUso;
}

export const PASOS_GUIA: PasoGuiaControl[] = [
  "bienvenida",
  "primera-mirada",
  "capas",
  "modos",
  "seguridad",
  "privacidad",
  "permisos",
  "voz",
  "practica",
  "final",
];

export interface InterfazGuardadoGuia {
  guardar(estado: EstadoGuiaControl): Promise<void>;
  leer(): Promise<EstadoGuiaControl | null>;
}

export class GuiaControlDirecto {
  private estado: EstadoGuiaControl;
  private guardado?: InterfazGuardadoGuia;

  constructor(estadoInicial?: Partial<EstadoGuiaControl>, guardado?: InterfazGuardadoGuia) {
    this.estado = {
      paso: "bienvenida",
      privacidadAceptada: false,
      soloLocal: false,
      permisosPendientes: [],
      fasePrimerUso: "pendiente",
      ...estadoInicial,
    };
    this.guardado = guardado;
  }

  pasoCapas(): boolean {
    return this.estado.paso === "capas";
  }

  obtenerEstado(): EstadoGuiaControl {
    return { ...this.estado };
  }

  getPasoSiguiente(): PasoGuiaControl | null {
    const indice = PASOS_GUIA.indexOf(this.estado.paso);
    if (indice < PASOS_GUIA.length - 1) {
      return PASOS_GUIA[indice + 1];
    }
    return null;
  }

  getPasoAnterior(): PasoGuiaControl | null {
    const indice = PASOS_GUIA.indexOf(this.estado.paso);
    if (indice > 0) {
      return PASOS_GUIA[indice - 1];
    }
    return null;
  }

  async siguiente(): Promise<void> {
    if (!this.puedeSeguir()) return;
    const proximo = this.getPasoSiguiente();
    if (proximo) {
      this.estado.paso = proximo;
      // Al llegar al final, marcamos como elegido
      if (proximo === "final") {
        this.estado.fasePrimerUso = "elegido";
      }
      // Al pasar de la práctica o primera mirada, podemos marcar ensayado
      if (this.estado.paso === "capas" && this.estado.fasePrimerUso === "pendiente") {
        this.estado.fasePrimerUso = "ensayado";
      }
      await this.persistir();
    }
  }

  async atras(): Promise<void> {
    const anterior = this.getPasoAnterior();
    if (anterior) {
      this.estado.paso = anterior;
      await this.persistir();
    }
  }

  async saltar(): Promise<void> {
    if (this.estado.paso === "permisos") {
      if (!this.estado.permisosPendientes.includes("permisos")) {
        this.estado.permisosPendientes.push("permisos");
      }
      await this.siguiente();
    }
  }

  puedeSeguir(): boolean {
    if (this.estado.paso === "privacidad") {
      return this.estado.privacidadAceptada || this.estado.soloLocal;
    }
    return true;
  }

  async decidirPrivacidad(aceptar: boolean, soloLocal: boolean): Promise<void> {
    this.estado.privacidadAceptada = aceptar;
    this.estado.soloLocal = soloLocal;
    await this.persistir();
  }

  async reanudar(guardado: EstadoGuiaControl): Promise<void> {
    this.estado = { ...guardado };
  }

  private async persistir(): Promise<void> {
    if (this.guardado) {
      await this.guardado.guardar(this.estado);
    }
  }
}
