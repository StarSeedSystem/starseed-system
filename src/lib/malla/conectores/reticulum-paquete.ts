/**
 * reticulum-paquete — lector/escritor de cabecera de paquete Reticulum (sin cifrado).
 * Formato público: byte 0 = banderas (bit7 IFAC, bit6 tipo de cabecera, bit5 bandera de contexto,
 * bit4 propagación, bits3-2 tipo de destino, bits1-0 tipo de paquete), byte 1 = saltos,
 * luego hash de destino de 16 bytes (cabecera tipo 1) o id de transporte de 16 bytes + hash de destino
 * de 16 bytes (cabecera tipo 2), luego 1 byte de contexto y el resto son datos.
 */

export type TipoPaquete = "datos" | "anuncio" | "peticion-enlace" | "prueba";
export type TipoDestino = "single" | "group" | "plain" | "link";

export interface Cabecera {
  ifac: boolean;
  tipoCabecera: 1 | 2;
  contexto: boolean;
  propagacion: number;
  destino: TipoDestino;
  paquete: TipoPaquete;
  saltos: number;
  idTransporte?: string;
  hashDestino: string;
  contextoByte: number;
  datos: Uint8Array;
}

export function leerPaquete(bytes: Uint8Array): { ok: true; cabecera: Cabecera } | { ok: false; error: string } {
  if (bytes.length > 500) {
    return { ok: false, error: "Paquete supera 500 bytes" };
  }

  if (bytes.length < 2) {
    return { ok: false, error: "Paquete demasiado corto" };
  }

  const flags = bytes[0];
  const ifac = (flags & 0b10000000) !== 0;
  if (ifac) {
    return { ok: false, error: "IFAC no soportado" };
  }

  const tipoCabecera = (flags & 0b01000000) !== 0 ? 2 : 1;
  const contexto = (flags & 0b00100000) !== 0;
  const propagacion = (flags & 0b00010000) !== 0 ? 1 : 0;
  const destinoBits = (flags & 0b00001100) >> 2;
  const paqueteBits = flags & 0b00000011;

  const tipoDestinoMap: TipoDestino[] = ["single", "group", "plain", "link"];
  const tipoPaqueteMap: TipoPaquete[] = ["datos", "anuncio", "peticion-enlace", "prueba"];

  const destino = tipoDestinoMap[destinoBits];
  const paquete = tipoPaqueteMap[paqueteBits];

  const saltos = bytes[1];

  let offset = 2;
  let idTransporte: string | undefined;
  let hashDestino: string;

  if (tipoCabecera === 1) {
    if (bytes.length < 19) {
      return { ok: false, error: "Cabecera tipo 1 requiere al menos 19 bytes" };
    }
    hashDestino = Buffer.from(bytes.slice(offset, offset + 16)).toString("hex");
    offset += 16;
  } else {
    if (bytes.length < 35) {
      return { ok: false, error: "Cabecera tipo 2 requiere al menos 35 bytes" };
    }
    idTransporte = Buffer.from(bytes.slice(offset, offset + 16)).toString("hex");
    offset += 16;
    hashDestino = Buffer.from(bytes.slice(offset, offset + 16)).toString("hex");
    offset += 16;
  }

  if (offset >= bytes.length) {
    return { ok: false, error: "Falta byte de contexto" };
  }

  const contextoByte = bytes[offset];
  offset += 1;

  const datos = bytes.slice(offset);

  return {
    ok: true,
    cabecera: {
      ifac,
      tipoCabecera,
      contexto,
      propagacion,
      destino,
      paquete,
      saltos,
      idTransporte,
      hashDestino,
      contextoByte,
      datos,
    },
  };
}

function validarHex32(valor: string, nombre: string): void {
  if (valor.length !== 32) {
    throw new RangeError(`${nombre} debe tener 32 caracteres hex`);
  }
  if (!/^[0-9a-f]{32}$/.test(valor)) {
    throw new RangeError(`${nombre} debe ser hexadecimal minúscula de 32 caracteres`);
  }
}

export function escribirPaquete(c: Omit<Cabecera, "datos"> & { datos: Uint8Array }): Uint8Array {
  validarHex32(c.hashDestino, "hashDestino");

  if (c.tipoCabecera === 2) {
    if (c.idTransporte === undefined) {
      throw new RangeError("Cabecera tipo 2 requiere idTransporte");
    }
    validarHex32(c.idTransporte, "idTransporte");
  }

  let flags = 0;
  if (c.tipoCabecera === 2) flags |= 0b01000000;
  if (c.contexto) flags |= 0b00100000;
  if (c.propagacion === 1) flags |= 0b00010000;

  const tipoDestinoMap: Record<TipoDestino, number> = {
    single: 0,
    group: 1,
    plain: 2,
    link: 3,
  };
  const tipoPaqueteMap: Record<TipoPaquete, number> = {
    datos: 0,
    anuncio: 1,
    "peticion-enlace": 2,
    prueba: 3,
  };

  flags |= (tipoDestinoMap[c.destino] << 2);
  flags |= tipoPaqueteMap[c.paquete];

  const headerSize = c.tipoCabecera === 1 ? 19 : 35;
  const totalSize = headerSize + c.datos.length;
  const result = new Uint8Array(totalSize);

  result[0] = flags;
  result[1] = c.saltos;

  let offset = 2;

  if (c.tipoCabecera === 2) {
    const idBytes = Buffer.from(c.idTransporte!, "hex");
    result.set(idBytes, offset);
    offset += 16;
  }

  const hashBytes = Buffer.from(c.hashDestino, "hex");
  result.set(hashBytes, offset);
  offset += 16;

  result[offset] = c.contextoByte;
  offset += 1;

  result.set(c.datos, offset);

  return result;
}

export function aumentarSalto(bytes: Uint8Array): Uint8Array | null {
  if (bytes.length < 2) {
    return null;
  }

  const saltos = bytes[1];
  if (saltos >= 128) {
    return null;
  }

  const copia = new Uint8Array(bytes);
  copia[1] = saltos + 1;
  return copia;
}

export function etiquetaPaquete(c: Cabecera): string {
  const hashCorto = c.hashDestino.slice(0, 4) + "…";
  let etiqueta = `${c.paquete} · ${c.saltos} salto${c.saltos !== 1 ? "s" : ""} · ${hashCorto}`;

  if (c.tipoCabecera === 2 && c.idTransporte) {
    const idCorto = c.idTransporte.slice(0, 4) + "…";
    etiqueta = `${c.paquete} · ${c.saltos} salto${c.saltos !== 1 ? "s" : ""} · ${idCorto} · ${hashCorto}`;
  }

  return etiqueta;
}