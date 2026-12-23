/**
 * Reparto entre aparatos (INT1222-T) · contrato: architecture/internet-gratuito-malla-1222.md §2. Puro: escribe órdenes de `tc`.
 *
 * Cada aparato tiene su propia cola, por su IP. Cuando no hay para todos, todas reciben lo mismo, abran una conexión o
 * cien; la de un aparato con StarSeed OS vale por dos. Lo que uno no usa lo usan los demás, hasta el tope de cada uno.
 */

/** Quien aún no ha aceptado: solo la ventana y StarSeed. */
export const SIN_ACEPTAR = "1:2";
const TURNO = 3000;

/** 10.83.x.y → x·256+y, el número de su cola. Los invitados empiezan en 10.83.1.0, así que nunca pisa las colas fijas. */
export function numeroDe(ip) {
  const [, , c, d] = String(ip).split(".").map(Number);
  return c * 256 + d;
}
const colaDe = (ip) => `1:${numeroDe(ip).toString(16)}`;
const kbit = (n) => `${Math.max(8, Math.round(n))}kbit`;

/** @param {{ bajada: string, subida?: string | null }} por la interfaz de los invitados, y la que imita su subida si existe */
export function crearReparto(por, { invitado, instalado, hoja = "pfifo limit 60" }) {
  const lados = [[por.bajada, "dst"], ...(por.subida ? [[por.subida, "src"]] : [])];
  const cola = (dev, id, tope, turno) => [
    `class replace dev ${dev} parent 1:1 classid ${id} htb rate 8kbit ceil ${kbit(tope)} quantum ${turno}`,
    `qdisc replace dev ${dev} parent ${id} ${hoja}`,
  ];
  return {
    total: (kbps) => lados.map(([dev]) => `class replace dev ${dev} parent 1: classid 1:1 htb rate ${kbit(kbps)} ceil ${kbit(kbps)}`),
    base: () => lados.flatMap(([dev]) => cola(dev, SIN_ACEPTAR, invitado, TURNO)),
    abrir: (ip, nivel) => lados.flatMap(([dev, lado]) => [
      ...cola(dev, colaDe(ip), nivel === "instalado" ? instalado : invitado, nivel === "instalado" ? TURNO * 2 : TURNO),
      `filter add dev ${dev} parent 1: protocol ip prio ${numeroDe(ip)} u32 match ip ${lado} ${ip}/32 flowid ${colaDe(ip)}`,
    ]),
    cerrar: (ip) => lados.flatMap(([dev]) => [`filter del dev ${dev} parent 1: protocol ip prio ${numeroDe(ip)}`, `class del dev ${dev} classid ${colaDe(ip)}`]),
  };
}
