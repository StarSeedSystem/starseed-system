/**
 * Comprueba que una imagen sirve como referencia para el diálogo 3D (G3D1011E). Quien monta el diálogo
 * (`Generar3D`, prop `imagenInicial`) la abre; aquí no se envía nada a ningún sitio.
 */
export async function usarComoReferencia3D(url: string): Promise<void> {
  if (!/^(https?:|blob:|data:image\/)/i.test(url)) throw new Error("Esa imagen no tiene un archivo que el taller 3D pueda leer.");
}
