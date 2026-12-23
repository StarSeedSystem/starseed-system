import type { EstadoPreparacion, PuertosNativo } from "./__tests__/preparacion-1221.types";

export type { EstadoPreparacion, PuertosNativo };

export function estadoPreparacion(puertos: PuertosNativo | null | undefined): EstadoPreparacion {
  if (puertos === null || puertos === undefined) {
    return {
      plataforma: "ninguno",
      permisos: {
        accesibilidad: "no-aplica",
        grabacion: "no-aplica",
        microfono: "no-aplica",
      },
      puertaPropia: false,
      ultimoCuadroMs: 0,
      atajoRegistrado: false,
    };
  }

  const plataforma = "macos";

  const permisosAccesibilidad: "si" | "no" | "desconocido" | "no-aplica" =
    puertos.accesibilidad === "si"
      ? "si"
      : puertos.accesibilidad === "no"
      ? "no"
      : puertos.accesibilidad === undefined
      ? "desconocido"
      : "no-aplica";

  const permisosGrabacion: "si" | "no" | "desconocido" | "no-aplica" =
    puertos.grabacion === "si"
      ? "si"
      : puertos.grabacion === "no"
      ? "no"
      : puertos.grabacion === undefined
      ? "desconocido"
      : "no-aplica";

  const permisosMicrofono: "si" | "no" | "desconocido" | "no-aplica" =
    puertos.microfono === "si"
      ? "si"
      : puertos.microfono === "no"
      ? "no"
      : puertos.microfono === undefined
      ? "desconocido"
      : "no-aplica";

  return {
    plataforma,
    permisos: {
      accesibilidad: permisosAccesibilidad,
      grabacion: permisosGrabacion,
      microfono: permisosMicrofono,
    },
    puertaPropia: false,
    ultimoCuadroMs: 0,
    atajoRegistrado: false,
  };
}
