import { Boton } from "./mando-modelo";

export function codificarNec(direccion: number, comando: number): number[] {
  if (!Number.isInteger(direccion) || direccion < 0 || direccion > 255) {
    throw new RangeError("direccion debe ser entero 0..255");
  }
  if (!Number.isInteger(comando) || comando < 0 || comando > 255) {
    throw new RangeError("comando debe ser entero 0..255");
  }

  const duraciones: number[] = [9000, 4500];

  const bits: number[] = [];
  for (let i = 0; i < 8; i++) bits.push((direccion >> i) & 1);
  for (let i = 0; i < 8; i++) bits.push((~direccion >> i) & 1);
  for (let i = 0; i < 8; i++) bits.push((comando >> i) & 1);
  for (let i = 0; i < 8; i++) bits.push((~comando >> i) & 1);

  for (const bit of bits) {
    duraciones.push(560);
    duraciones.push(bit === 0 ? 560 : 1690);
  }

  duraciones.push(560);

  return duraciones;
}

export function parsearCodigoNec(hex: string): { direccion: number; comando: number } | null {
  const limpio = hex.trim().toUpperCase().replace(/^0X/, "");
  if (!/^[0-9A-F]{4}$/.test(limpio)) return null;

  const direccion = parseInt(limpio.slice(0, 2), 16);
  const comando = parseInt(limpio.slice(2, 4), 16);

  return { direccion, comando };
}

export function patronInfrarrojo(a: Boton): { portadoraHz: 38000; duraciones: number[] } | null {
  if (a.accion.tipo !== "ir") return null;
  if (a.accion.protocolo !== "nec") return null;
  if (!a.accion.codigo) return null;

  const parsed = parsearCodigoNec(a.accion.codigo);
  if (!parsed) return null;
  if (parsed.direccion === 0 && parsed.comando === 0) return null;

  return {
    portadoraHz: 38000,
    duraciones: codificarNec(parsed.direccion, parsed.comando),
  };
}

export function lineaDeComando(a: Boton): string | null {
  if (a.accion.tipo !== "comando") return null;
  if (!a.accion.texto) return null;

  const recortado = a.accion.texto.trim();
  if (recortado.length > 200) return null;
  if (/[\x00-\x1F\x7F]/.test(recortado)) return null;

  return recortado + "\n";
}

export function paqueteDeBoton(
  b: Boton
):
  | { tipo: "ir"; portadoraHz: number; duraciones: number[] }
  | { tipo: "linea"; linea: string }
  | { tipo: "tecla"; codigo: string }
  | { tipo: "eje" }
  | null {
  switch (b.accion.tipo) {
    case "ir": {
      const ir = patronInfrarrojo(b);
      if (!ir) return null;
      return { tipo: "ir", portadoraHz: ir.portadoraHz, duraciones: ir.duraciones };
    }
    case "comando": {
      const linea = lineaDeComando(b);
      if (!linea) return null;
      return { tipo: "linea", linea };
    }
    case "tecla": {
      if (!b.accion.codigo) return null;
      return { tipo: "tecla", codigo: b.accion.codigo };
    }
    case "eje": {
      if (!b.accion.eje) return null;
      return { tipo: "eje" };
    }
    default:
      return null;
  }
}