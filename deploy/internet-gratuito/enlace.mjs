/**
 * El teléfono que da internet al nodo (INT1222-U) · contrato: architecture/internet-gratuito-malla-1222.md §3. Puro.
 *
 * Por Bluetooth caben unos cientos de kb/s (de 130 a 290 en la Maggabox, con el teléfono lejos), y al salir por ahí se junta todo: lo de los invitados y lo del propio nodo. Si
 * se llena, las respuestas pasan de 0,1 a más de 1 segundo y hasta se pierden las preguntas que comprueban el teléfono. Se
 * hace la fila aquí, un poco por debajo de lo que cabe: lo pequeño pasa primero, y lo demás a medias entre nodo e invitados.
 */
export const INTERFAZ = "ssg-tel";
const INICIO = 200;
const MINIMO = 100;

export function crearEnlace({ maximo = 2000 } = {}) {
  const inicio = Math.min(INICIO, maximo);
  let tope = inicio;
  let mejor = Infinity;
  let seguidas = 0;
  let propio = 0;
  /** Donde se llenó la última vez: hasta cerca se sube deprisa, y desde ahí, despacio. */
  let techo = Infinity;
  return {
    /**
     * @param {number | null} ms la respuesta más rápida del teléfono en una tanda; `null` si calló.
     * @param {number} total kb/s que pasaron desde la vez anterior, sumando los dos sentidos: comparten la misma radio.
     * @param {number} invitados cuántos de ellos eran de los invitados.
     */
    anotar(ms, total, invitados) {
      if (ms !== null) mejor = Math.min(mejor, ms);
      const llena = ms === null || ms > Math.max(250, mejor * 3);
      seguidas = llena ? seguidas + 1 : 0;
      propio = Math.max(0, total - invitados);
      // Una sola respuesta lenta puede ser la radio: hacen falta dos seguidas.
      if (seguidas >= 2) {
        if (seguidas === 2) techo = tope;
        tope = Math.max(MINIMO, Math.min(tope, Math.max(total, tope / 2)) * 0.8);
      } else if (!llena && (total > tope * 0.7 || tope < inicio)) tope = Math.min(maximo, tope * (tope < techo * 0.8 ? 1.15 : 1.03));
      return Math.round(tope);
    },
    tope: () => Math.round(tope),
    /** Lo que el nodo no usa es de los invitados, y nunca menos de la mitad. */
    ofrece: (limite) => Math.min(limite, Math.round(Math.max(tope / 2, tope - propio))),
  };
}

const fila = (kbps, hoja) => {
  const clase = (id, padre, parte, prio) => `class replace dev ${INTERFAZ} parent ${padre} classid ${id} htb rate ${Math.round(kbps * parte)}kbit ceil ${kbps}kbit burst 3000 cburst 3000 quantum 1500 prio ${prio}`;
  return [clase("1:1", "1:", 1, 0), clase("1:10", "1:1", 0.2, 0), clase("1:20", "1:1", 0.4, 1), clase("1:30", "1:1", 0.4, 1), ...(hoja ? ["10", "20", "30"].map((n) => `qdisc replace dev ${INTERFAZ} parent 1:${n} ${hoja}`) : [])];
};
/** A los invitados se les reconoce en los dos sentidos por el puerto con que salen (`postrouting` en nodo-linux.sh). */
export const PUERTOS_INVITADOS = [0xf000, 0xffff];
const quien = (donde, id, ...que) => `filter add dev ${INTERFAZ} parent 1: protocol ip prio ${donde} u32 ${que.map((q) => `match ${q}`).join(" ")} flowid 1:${id}`;
/** Órdenes de `tc`. Los dos sentidos hacen la misma fila: comparten la radio. */
export const ordenesEnlace = {
  /** `hoja`: la fila de dentro de cada parte. */
  poner: (dev, kbps, hoja) => [
    `qdisc replace dev ${INTERFAZ} root handle 2: tbf rate 1gbit burst 2000 limit 100000`, // parte los paquetes que el núcleo junta de 64 KB en 64 KB
    `qdisc replace dev ${INTERFAZ} parent 2:1 handle 1: htb default 30`,
    ...fila(kbps, hoja),
    quien(1, 10, "u16 0 0xff00 at 2"), // menos de 256 bytes: comprobaciones, nombres, abrir una página, voz
    quien(2, 20, "ip sport 0xf000 0xf000"),
    quien(3, 20, "ip dport 0xf000 0xf000"),
    `qdisc add dev ${dev} clsact`,
    ...["egress", "ingress"].map((lado) => `filter add dev ${dev} ${lado} protocol ip prio 1 u32 match u32 0 0 action mirred egress redirect dev ${INTERFAZ}`),
  ],
  cambiar: (kbps) => fila(kbps, null),
};
