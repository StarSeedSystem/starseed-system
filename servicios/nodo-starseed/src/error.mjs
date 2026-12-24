/** Un «no» con su código HTTP y un motivo que se puede enseñar a la persona. */
export class ErrorNodo extends Error {
  constructor(codigo, mensaje) {
    super(mensaje);
    this.codigo = codigo;
  }
}
