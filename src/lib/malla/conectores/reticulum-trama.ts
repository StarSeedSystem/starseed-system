export const FLAG = 0x7e;
export const ESC = 0x7d;
export const XOR_ESC = 0x20;
export const MTU_RETICULUM = 500;

export function tramar(carga: Uint8Array): Uint8Array {
  if (carga.length > MTU_RETICULUM) {
    throw new RangeError("Carga excede MTU_RETICULUM");
  }
  const escaped: number[] = [];
  for (let i = 0; i < carga.length; i++) {
    const b = carga[i];
    if (b === FLAG || b === ESC) {
      escaped.push(ESC);
      escaped.push(b ^ XOR_ESC);
    } else {
      escaped.push(b);
    }
  }
  const result = new Uint8Array(escaped.length + 2);
  result[0] = FLAG;
  result.set(escaped, 1);
  result[result.length - 1] = FLAG;
  return result;
}

export class DestramadorHdlc {
  private maxTrama: number;
  private buffer: number[] = [];
  private enEscapado = false;

  constructor(maxTrama = 1024) {
    this.maxTrama = maxTrama;
  }

  public reiniciar(): void {
    this.buffer = [];
    this.enEscapado = false;
  }

  public alimentar(bytes: Uint8Array): Uint8Array[] {
    const tramas: Uint8Array[] = [];
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if (b === FLAG) {
        if (this.enEscapado) {
          this.reiniciar();
          continue;
        }
        if (this.buffer.length > 0) {
          if (this.buffer.length <= this.maxTrama) {
            tramas.push(new Uint8Array(this.buffer));
          }
          this.buffer = [];
        }
        continue;
      }

      if (this.enEscapado) {
        if (b !== 0x5e && b !== 0x5d) {
          this.reiniciar();
          continue;
        }
        this.buffer.push(b ^ XOR_ESC);
        this.enEscapado = false;
      } else if (b === ESC) {
        this.enEscapado = true;
      } else {
        this.buffer.push(b);
        if (this.buffer.length > this.maxTrama) {
          this.reiniciar();
        }
      }
    }
    return tramas;
  }
}

const FEND = 0xc0;
const FESC = 0xdb;
const TFEND = 0xdc;
const TFESC = 0xdd;

export function kissEnvolver(carga: Uint8Array, orden = 0x00, puerto = 0): Uint8Array {
  const cmd = ((puerto & 0x0F) << 4) | (orden & 0x0F);
  const escaped: number[] = [cmd];
  for (let i = 0; i < carga.length; i++) {
    const b = carga[i];
    if (b === FEND) {
      escaped.push(FESC);
      escaped.push(TFEND);
    } else if (b === FESC) {
      escaped.push(FESC);
      escaped.push(TFESC);
    } else {
      escaped.push(b);
    }
  }
  const result = new Uint8Array(escaped.length + 2);
  result[0] = FEND;
  result.set(escaped, 1);
  result[result.length - 1] = FEND;
  return result;
}

export function kissDesenvolver(bytes: Uint8Array): { orden: number; puerto: number; carga: Uint8Array }[] {
  const result: { orden: number; puerto: number; carga: Uint8Array }[] = [];
  let i = 0;
  while (i < bytes.length) {
    if (bytes[i] === FEND) {
      i++;
      continue;
    }
    const frameBytes: number[] = [];
    while (i < bytes.length && bytes[i] !== FEND) {
      if (bytes[i] === FESC && i + 1 < bytes.length) {
        i++;
        const nextB = bytes[i];
        if (nextB === TFEND) frameBytes.push(FEND);
        else if (nextB === TFESC) frameBytes.push(FESC);
        else frameBytes.push(nextB);
      } else {
        frameBytes.push(bytes[i]);
      }
      i++;
    }
    if (frameBytes.length > 0) {
      const cmdByte = frameBytes[0];
      const puerto = (cmdByte >> 4) & 0x0F;
      const orden = cmdByte & 0x0F;
      const carga = new Uint8Array(frameBytes.slice(1));
      result.push({ orden, puerto, carga });
    }
  }
  return result;
}
