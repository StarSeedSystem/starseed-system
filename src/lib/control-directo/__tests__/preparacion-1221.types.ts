export interface EstadoPreparacion {
  plataforma: "macos" | "ninguno";
  permisos: {
    accesibilidad: "si" | "no" | "desconocido" | "no-aplica";
    grabacion: "si" | "no" | "desconocido" | "no-aplica";
    microfono: "si" | "no" | "desconocido" | "no-aplica";
  };
  puertaPropia: boolean;
  ultimoCuadroMs: number;
  atajoRegistrado: boolean;
}

export interface PuertosNativo {
  accesibilidad: "si" | "no" | "desconocido";
  grabacion: "si" | "no" | "desconocido";
  microfono: "si" | "no" | "desconocido";
}
