import type { Boton } from "./mando-modelo";

export function codificarNec(direccion: number, comando: number): number[] {
  if (!Number.isInteger(direccion) || direccion < 0 || direccion > 255) {
    throw new RangeError("direccion debe ser entero 0..255");
  }
  if (!Number.isInteger(comando) || comando < 0 || comando > 255) {
    throw new RangeError("comando debe ser entero 0..255");
  }

  const duraciones: number[] = [9000, 4500];

  const bytes = [
    direccion,
    ~direccion & 0xff,
    comando,
    ~comando & 0xff,
  ];

  for (const byte of bytes) {
    for (let bit = 0; bit < 8; bit++) {
      const esUno = (byte >> bit) & 1;
      duraciones.push(560);
      duraciones.push(esUno ? 1690 : 560);
    }
  }

  duraciones.push(560);
  return duraciones;
}

export function parsearCodigoNec(hex: string): { direccion: number; comando: number } | null {
  const limpio = hex.startsWith("0x") || hex.startsWith("0X") ? hex.slice(2) : hex;
  if (!/^[0-9a-fA-F]{4}$/.test(limpio)) return null;

  const direccion = parseInt(limpio.slice(0, 2), 16);
  const comando = parseInt(limpio.slice(2, 4), 16);
  return { direccion, comando };
}

export function patronInfrarrojo(
  a: Extract<Boton, { tipo: "ir" }>
): { portadoraHz: 38000; duraciones: number[] } | null {
  if (a.protocolo !== "nec") return null;
  const parsed = parsearCodigoNec(a.codigo ?? "");
  if (!parsed) return null;
  return {
    portadoraHz: 38000,
    duraciones: codificarNec(parsed.direccion, parsed.comando),
  };
}

export function lineaDeComando(
  a: Extract<Boton, { tipo: "comando" }>
): string | null {
  if (!a.codigo) return null;
  const recortado = a.codigo.trim();
  if (recortado.length > 200) return null;
  if (/[\x00-\x1f\x7f]/.test(recortado)) return null;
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
  switch (b.tipo) {
    case "ir": {
      const ir = patronInfrarrojo(b as Extract<Boton, { tipo: "ir" }>);
      return ir ? { tipo: "ir", portadoraHz: ir.portadoraHz, duraciones: ir.duraciones } : null;
    }
    case "comando": {
      const linea = lineaDeComando(b as Extract<Boton, { tipo: "comando" }>);
      return linea ? { tipo: "linea", linea } : null;
    }
    case "tecla": {
      return b.tecla ? { tipo: "tecla", codigo: b.tecla } : null;
    }
    case "eje": {
      return b.eje ? { tipo: "eje" } : null;
    }
    default:
      return null;
  }
}