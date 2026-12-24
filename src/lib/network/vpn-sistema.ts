/**
 * VPN1224A · La VPN de TODO el aparato, con la función de VPN que trae cada sistema. Aquí se prepara el archivo de WireGuard
 * que esa función entiende, con la red local y la malla por fuera. Todo pasa en la página: el archivo lleva una clave privada y
 * no se guarda ni se manda a ningún sitio. Contrato: `architecture/vpn-y-malla-1223.md`.
 */

export type SistemaVpn = "android" | "iphone" | "mac" | "windows" | "linux";

export interface OpcionesSistema {
  /** La red de casa, el Wi-Fi directo y los anuncios de la malla no entran en el túnel. */
  mallaFuera: boolean;
  /** Solo Android: StarSeed OS entera va por fuera, también lo que hace por internet. */
  appFuera: boolean;
  /** El IPv6 no se escapa por fuera cuando el servidor no lo da. */
  cerrarIpv6: boolean;
  /** Solo Windows: cortar todo lo que no vaya por la VPN, también la red local. */
  bloqueoTotal: boolean;
  /** Direcciones o redes que van siempre por fuera. */
  fuera: string[];
  /** Vacío: los del archivo. */
  dns: string[];
}

export const OPCIONES_SISTEMA: OpcionesSistema = { mallaFuera: true, appFuera: true, cerrarIpv6: true, bloqueoTotal: false, fuera: [], dns: [] };
export const NOMBRE_SISTEMA: Record<SistemaVpn, string> = { android: "Android", iphone: "iPhone o iPad", mac: "Mac", windows: "Windows", linux: "Linux" };
export const APP_ANDROID = "app.starseed.os";
export const ARCHIVO_SISTEMA = "starseed.conf";

/** Privadas, enlace local, CGNAT y multidifusión: por donde se encuentran y se hablan las neuronas cercanas. */
const LOCALES = ["10.0.0.0/8", "100.64.0.0/10", "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/3"];
/** Todo el IPv6 público. Lo local (`fe80::`, `fd00::`, `ff00::`) queda fuera sin nombrarlo. */
const IPV6_PUBLICO = "2000::/3";
/** Sin una dirección IPv6 en el túnel, iPhone no captura ese tráfico y saldría directo. */
const IPV6_SIN_SALIDA = "fd53:7461:7253:6565::2/128";

interface Red4 { base: number; bits: number }

export function red4(texto: string): Red4 | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/.exec(texto.trim());
  if (!m) return null;
  const n = m.slice(1, 5).map(Number);
  const bits = m[5] === undefined ? 32 : Number(m[5]);
  if (n.some((x) => x > 255) || bits > 32) return null;
  const base = n.reduce((a, x) => a * 256 + x, 0);
  return { base: base - (base % 2 ** (32 - bits)), bits };
}
const escribir = (r: Red4) => `${[24, 16, 8, 0].map((d) => Math.floor(r.base / 2 ** d) % 256).join(".")}/${r.bits}`;
const contiene = (a: Red4, b: Red4) => a.bits <= b.bits && b.base - (b.base % 2 ** (32 - a.bits)) === a.base;

/** `redes` sin nada de `quitar`, en las menos piezas posibles. */
export function restarRedes(redes: string[], quitar: string[]): string[] {
  const fuera = quitar.map(red4).filter((x): x is Red4 => x !== null);
  const partir = (r: Red4): Red4[] => {
    if (fuera.some((q) => contiene(q, r))) return [];
    if (!fuera.some((q) => contiene(r, q))) return [r];
    const mitad = { base: r.base, bits: r.bits + 1 };
    return [mitad, { base: r.base + 2 ** (31 - r.bits), bits: r.bits + 1 }].flatMap(partir);
  };
  return redes.map(red4).filter((x): x is Red4 => x !== null).flatMap(partir).map(escribir);
}

const lista = (v: string | undefined) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
/** Lo que un archivo de WireGuard puede traer y no ejecuta nada. Lo demás (`PostUp`…) no pasa. */
const DE_INTERFAZ = ["PrivateKey", "Address", "DNS", "MTU"];
const DE_SERVIDOR = ["PublicKey", "PresharedKey", "Endpoint", "AllowedIPs", "PersistentKeepalive"];

function leer(texto: string): { interfaz: Record<string, string>; servidor: Record<string, string> } {
  const interfaz: Record<string, string> = {};
  const servidores: Array<Record<string, string>> = [];
  let donde: Record<string, string> | null = null;
  let validas: string[] = [];
  for (const cruda of texto.split(/\r?\n/)) {
    const linea = cruda.replace(/#.*/, "").trim();
    if (/^\[interface\]$/i.test(linea)) { donde = interfaz; validas = DE_INTERFAZ; }
    else if (/^\[peer\]$/i.test(linea)) { servidores.push((donde = {})); validas = DE_SERVIDOR; }
    else if (linea && donde) {
      const i = linea.indexOf("=");
      const clave = validas.find((c) => c.toLowerCase() === linea.slice(0, i).trim().toLowerCase());
      const valor = linea.slice(i + 1).trim();
      if (clave) donde[clave] = /^(Address|DNS|AllowedIPs)$/.test(clave) && donde[clave] ? `${donde[clave]}, ${valor}` : valor;
    }
  }
  if (servidores.length > 1) throw new Error("Ese archivo tiene varios servidores. Usa uno que tenga solo uno.");
  const servidor = servidores[0];
  if (!interfaz.PrivateKey || !interfaz.Address || !servidor?.PublicKey || !servidor.Endpoint) throw new Error("Eso no parece un archivo de WireGuard completo.");
  return { interfaz, servidor };
}

/** El archivo listo para la VPN de ese sistema. Lanza un Error ya escrito para la persona. */
export function prepararParaSistema(texto: string, sistema: SistemaVpn, o: OpcionesSistema): string {
  const { interfaz, servidor } = leer(texto);
  const malas = o.fuera.filter((x) => !red4(x));
  if (malas.length) throw new Error(`Esto no es una dirección ni una red: ${malas.join(", ")}`);
  const dns = o.dns.length ? o.dns : lista(interfaz.DNS);
  const [direcciones, permitidas] = [lista(interfaz.Address), lista(servidor.AllowedIPs)];
  const daIpv6 = direcciones.some((x) => x.includes(":")) && permitidas.some((x) => x.includes(":"));
  const todo = permitidas.includes("0.0.0.0/0") || (permitidas.includes("0.0.0.0/1") && permitidas.includes("128.0.0.0/1"));

  let v4 = permitidas.filter((x) => red4(x));
  let v6 = permitidas.filter((x) => x.includes(":"));
  if (todo) {
    const punto = servidor.Endpoint.replace(/:\d+$/, "");
    const quitar = [...(o.mallaFuera ? LOCALES : []), ...o.fuera];
    if (sistema === "windows" && o.bloqueoTotal) v4 = ["0.0.0.0/0"];
    // En Linux, NetworkManager ya deja la red local por fuera cuando la ruta es entera, y además cuida el camino al servidor.
    else if (sistema === "linux" && !o.fuera.length) v4 = ["0.0.0.0/0"];
    else if (sistema === "linux" && !red4(punto)) throw new Error("En Linux, para dejar direcciones por fuera, el servidor tiene que estar escrito con su número y no con un nombre.");
    else if (quitar.length || sistema === "windows") v4 = restarRedes(["0.0.0.0/0"], [...quitar, ...(red4(punto) ? [punto] : [])]);
    else v4 = ["0.0.0.0/0"];
    // Un DNS dentro de una red privada solo existe al otro lado del túnel.
    for (const d of dns) if (red4(d) && !v4.some((r) => contiene(red4(r)!, red4(d)!))) v4.push(`${d}/32`);
    const entero = v4.includes("0.0.0.0/0");
    v6 = daIpv6 || o.cerrarIpv6 ? [entero ? "::/0" : IPV6_PUBLICO] : [];
    if (!daIpv6 && o.cerrarIpv6 && !direcciones.some((x) => x.includes(":"))) direcciones.push(IPV6_SIN_SALIDA);
  }
  const lineas = [
    "[Interface]", `PrivateKey = ${interfaz.PrivateKey}`, `Address = ${direcciones.join(", ")}`,
    dns.length && `DNS = ${dns.join(", ")}`, interfaz.MTU && `MTU = ${interfaz.MTU}`,
    sistema === "android" && o.appFuera && `ExcludedApplications = ${APP_ANDROID}`,
    "", "[Peer]", `PublicKey = ${servidor.PublicKey}`, servidor.PresharedKey && `PresharedKey = ${servidor.PresharedKey}`,
    `Endpoint = ${servidor.Endpoint}`, `AllowedIPs = ${[...v4, ...v6].join(", ")}`,
    servidor.PersistentKeepalive && `PersistentKeepalive = ${servidor.PersistentKeepalive}`,
  ];
  return `${lineas.filter((l) => typeof l === "string").join("\n")}\n`;
}
