/**
 * Nombre accesible del botón de cada permiso en la bienvenida.
 * Empieza por el texto visible del botón (WCAG 2.5.3, «etiqueta en el nombre»)
 * para que el control por voz siga encontrándolo.
 */
export function nombrarBotonPermiso(etiqueta: string, concedido: boolean): string {
  return `${concedido ? "Concedido" : "Permitir"}: ${etiqueta}`;
}
