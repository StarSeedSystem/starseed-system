// Red de los contenedores: dos puentes propios, uno con salida a internet y otro sin ella.
// Desde un contenedor NO se llega al propio nodo, a sus otros servicios, a redes privadas ni a los datos internos de la
// nube (169.254.169.254); tampoco se puede enviar correo directo. Entre contenedores no se ven (icc apagado).
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const correr = promisify(execFile);

export const REDES = {
  con: { nombre: "starseed-nodos", puente: "ssnodos0", subred: "10.77.0.0/24", interna: false },
  sin: { nombre: "starseed-nodos-int", puente: "ssnodos1", subred: "10.78.0.0/24", interna: true },
};
const PRIVADAS = ["0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/3"];
const CADENA = "STARSEED-NODOS", ENTRADA = "STARSEED-NODOS-IN";

export function reglas() {
  return {
    [CADENA]: [
      ["-m", "conntrack", "--ctstate", "ESTABLISHED,RELATED", "-j", "RETURN"],
      ...PRIVADAS.map((r) => ["-d", r, "-j", "DROP"]),
      ["-p", "tcp", "-m", "multiport", "--dports", "25,465,587", "-j", "DROP"],
      ["-j", "RETURN"],
    ],
    [ENTRADA]: [["-m", "conntrack", "--ctstate", "ESTABLISHED,RELATED", "-j", "ACCEPT"], ["-j", "DROP"]],
  };
}

/** Se puede repetir siempre: deja la red como tiene que estar sin tocar las reglas de los demás. */
export async function asegurarRed(docker, ipt = (...a) => correr("iptables", ["-w", "10", ...a])) {
  for (const r of Object.values(REDES)) {
    try {
      await docker.json("GET", `/networks/${r.nombre}`);
    } catch (e) {
      if (e.estado !== 404) throw e;
      await docker.json("POST", "/networks/create", { json: {
        Name: r.nombre, Driver: "bridge", Internal: r.interna, EnableIPv6: false, IPAM: { Config: [{ Subnet: r.subred }] },
        Options: { "com.docker.network.bridge.name": r.puente, "com.docker.network.bridge.enable_icc": "false" },
      } });
    }
  }
  for (const [cadena, lista] of Object.entries(reglas())) {
    await ipt("-N", cadena).catch(() => {});
    // ¿Ya está igual? Entonces no se toca: vaciarla dejaría un instante sin protección.
    const esta = await Promise.all([...lista.map((l) => ipt("-C", cadena, ...l).then(() => true, () => false))]);
    if (esta.every(Boolean)) continue;
    await ipt("-I", cadena, "1", "-j", "DROP");
    await ipt("-D", cadena, "1").catch(() => {});
    await ipt("-F", cadena);
    for (const l of lista) await ipt("-A", cadena, ...l);
  }
  for (const r of Object.values(REDES)) {
    for (const [de, a] of [["DOCKER-USER", CADENA], ["INPUT", ENTRADA]]) {
      const l = ["-i", r.puente, "-j", a];
      if (!(await ipt("-C", de, ...l).then(() => true, () => false))) await ipt("-I", de, "1", ...l);
    }
  }
}
