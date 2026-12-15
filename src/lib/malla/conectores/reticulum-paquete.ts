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

const TIPO_PAQUETE_VALORES: Record<TipoPaquete, number> = {
  datos: 0,
  anuncio: 1,
  "peticion-enlace": 2,
  prueba: 3,
};

const TIPO_DESTINO_VALORES: Record<TipoDestino, number> = {
  single: 0,
  group: 1,
  plain: 2,
  link: 3,
};

const TIPO_PAQUETE_INVERSO: Record<number, TipoPaquete> = {
  0: "datos",
  1: "anuncio",
  2: "peticion-enlace",
  3: "prueba",
};

const TIPO_DESTINO_INVERSO: Record<number, TipoDestino> = {
  0: "single",
  1: "group",
  2: "plain",
  3: "link",
};

function esHexValido(valor: string, longitud: number): boolean {
  if (valor.length !== longitud) return false;
  return /^[0-9a-f]+$/i.test(valor);
}

function normalizarHex(valor: string): string {
  return valor.toLowerCase();
}

export function leerPaquete(bytes: Uint8Array): { ok: true; cabecera: Cabecera } | { ok: false; error: string } {
  if (bytes.length > 500) {
    return { ok: false, error: "Paquete supera 500 bytes" };
  }

  if (bytes.length < 2) {
    return { ok: false, error: "Paquete demasiado corto" };
  }

  const byte0 = bytes[0];
  const ifac = (byte0 & 0x80) !== 0;
  if (ifac) {
    return { ok: false, error: "IFAC no soportado" };
  }

  const tipoCabeceraBit = (byte0 & 0x40) !== 0;
  const tipoCabecera = tipoCabeceraBit ? 2 : 1;
  const propagacion = (byte0 & 0x30) >> 4;
  const contexto = (propagacion & 0x02) !== 0;
  const destinoBits = (byte0 & 0x0c) >> 2;
  const paqueteBits = byte0 & 0x03;

  const saltos = bytes[1];

  const minLengthTipo1 = 19;
  const minLengthTipo2 = 35;

  if (tipoCabecera === 1 && bytes.length < minLengthTipo1) {
    return { ok: false, error: "Paquete tipo 1 demasiado corto" };
  }
  if (tipoCabecera === 2 && bytes.length < minLengthTipo2) {
    return { ok: false, error: "Paquete tipo 2 demasiado corto" };
  }

  let offset = 2;
  let idTransporte: string | undefined;
  let hashDestino: string;

  if (tipoCabecera === 1) {
    const hashBytes = bytes.slice(offset, offset + 16);
    hashDestino = normalizarHex(Buffer.from(hashBytes).toString("hex"));
    offset += 16;
  } else {
    const idTransporteBytes = bytes.slice(offset, offset + 16);
    idTransporte = normalizarHex(Buffer.from(idTransporteBytes).toString("hex"));
    offset += 16;

    const hashBytes = bytes.slice(offset, offset + 16);
    hashDestino = normalizarHex(Buffer.from(hashBytes).toString("hex"));
    offset += 16;
  }

  if (offset >= bytes.length) {
    return { ok: false, error: "Falta contextoByte" };
  }

  const contextoByte = bytes[offset];
  offset += 1;

  const datos = bytes.slice(offset);

  const destino = TIPO_DESTINO_INVERSO[destinoBits];
  const paquete = TIPO_PAQUETE_INVERSO[paqueteBits];

  if (!destino || !paquete) {
    return { ok: false, error: "Tipo de destino o paquete inválido" };
  }

  const cabecera: Cabecera = {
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
  };

  return { ok: true, cabecera };
}

export function escribirPaquete(c: Omit<Cabecera, "datos"> & { datos: Uint8Array }): Uint8Array {
  if (!esHexValido(c.hashDestino, 32)) {
    throw new RangeError("hashDestino debe ser hex de 32 caracteres");
  }

  if (c.tipoCabecera === 2) {
    if (!c.idTransporte) {
      throw new RangeError("Cabecera tipo 2 requiere idTransporte");
    }
    if (!esHexValido(c.idTransporte, 32)) {
      throw new RangeError("idTransporte debe ser hex de 32 caracteres");
    }
  }

  let byte0 = 0;
  if (c.ifac) byte0 |= 0x80;
  if (c.tipoCabecera === 2) byte0 |= 0x40;
  byte0 |= (c.propagacion & 0x03) << 4;
  byte0 |= (TIPO_DESTINO_VALORES[c.destino] & 0x03) << 2;
  byte0 |= TIPO_PAQUETE_VALORES[c.paquete] & 0x03;

  const partes: number[] = [byte0, c.saltos & 0xff];

  if (c.tipoCabecera === 1) {
    partes.push(...Array.from(Buffer.from(c.hashDestino, "hex")));
  } else {
    partes.push(...Array.from(Buffer.from(c.idTransporte!, "hex")));
    partes.push(...Array.from(Buffer.from(c.hashDestino, "hex")));
  }

  partes.push(c.contextoByte & 0xff);
  partes.push(...Array.from(c.datos));

  return new Uint8Array(partes);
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
  const partes = [
    c.paquete,
    `${c.saltos} saltos`,
    c.hashDestino,
  ];

  if (c.tipoCabecera === 2 && c.idTransporte) {
    partes.push(`id:${c.idTransporte}`);
  }

  return partes.join(" · ");
}