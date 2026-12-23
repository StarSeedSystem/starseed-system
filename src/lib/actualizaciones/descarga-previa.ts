/**
 * (ACT1222A · 2026-12-22) ¿Puede la app bajar sola el instalador nuevo? Solo si el SISTEMA dice que la conexión no tiene
 * límite de datos. «No se sabe» cuenta como que sí lo tiene: 150 MB no se gastan sin permiso de la persona.
 * La puerta de la malla se carga a demanda: la ventana de actualización vive en el layout raíz y ese módulo pesa.
 */

/** Recién abierta la app, la primera lectura del sistema tarda unos segundos: se espera por ella como mucho esto. */
export const ESPERA_LECTURA_MS = 60_000;

export async function conexionSinLimite(esperaMs = ESPERA_LECTURA_MS): Promise<boolean> {
  try {
    const { estadoPuerta, suscribirPuerta } = await import("@/lib/malla/puerta/servicio");
    const leida = () => estadoPuerta().conexionMedida;
    if (leida() === null) {
      await new Promise<void>((listo) => {
        const acabar = () => {
          clearTimeout(tope);
          soltar();
          listo();
        };
        const tope = setTimeout(acabar, esperaMs);
        const soltar = suscribirPuerta(() => leida() !== null && acabar());
      });
    }
    return leida() === false;
  } catch {
    return false;
  }
}
