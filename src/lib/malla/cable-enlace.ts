/**
 * cable-enlace — Enlaces por cable (USB-red, Ethernet, Thunderbolt) para transferencias masivas (2026-12-14).
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`): clasifica interfaces de red, filtra enlaces por cable
 * válidos y calcula velocidad efectiva.
 */

export interface InterfazRed {
  nombre: string;
  tipo?: string;
  velocidadMbps?: number | null;
  activa: boolean;
  ipv4?: string | null;
  tieneVecino?: boolean;
}

export type TipoCable = "usb-red" | "ethernet" | "thunderbolt";

export interface EnlaceCable {
  interfaz: string;
  tipo: TipoCable;
  velocidadMbps: number | null;
  ipv4: string;
  puntoAPunto: boolean;
}

/** Valida si una cadena es una dirección IPv4 correcta con cuatro octetos de 0 a 255. */
function esIpv4Valida(ip: string | null | undefined): boolean {
  if (!ip || typeof ip !== "string") return false;
  const partes = ip.split(".");
  if (partes.length !== 4) return false;
  for (const p of partes) {
    if (!/^\d{1,3}$/.test(p)) return false;
    const n = Number(p);
    if (n < 0 || n > 255) return false;
  }
  return true;
}

/** Comprueba si la IPv4 está en bucle local (127.*). */
function esLocalhost(ip: string): boolean {
  return ip.startsWith("127.");
}

/** Comprueba si la IPv4 es de enlace local APIPA (169.254.*). */
function esApipa(ip: string): boolean {
  return ip.startsWith("169.254.");
}

export function clasificarInterfaz(i: InterfazRed): TipoCable | null {
  const nombre = (i.nombre || "").toLowerCase();
  const tipo = (i.tipo || "").toLowerCase();

  // Excluir wifi, loopback, virtual, contenedores, puentes genéricos, túneles
  if (
    nombre.startsWith("wl") ||
    nombre.startsWith("wlan") ||
    tipo === "wifi" ||
    nombre === "lo" ||
    nombre.startsWith("docker") ||
    nombre.startsWith("veth") ||
    nombre.startsWith("br-") ||
    nombre.startsWith("tun") ||
    nombre.startsWith("tap")
  ) {
    return null;
  }

  // USB-red: usb*, enx*, rndis*, ncm*
  if (
    nombre.startsWith("usb") ||
    nombre.startsWith("enx") ||
    nombre.startsWith("rndis") ||
    nombre.startsWith("ncm")
  ) {
    return "usb-red";
  }

  // Thunderbolt: thunderbolt*, tb*, bridge0 con tipo thunderbolt
  if (
    nombre.startsWith("thunderbolt") ||
    nombre.startsWith("tb") ||
    (nombre === "bridge0" && tipo === "thunderbolt")
  ) {
    return "thunderbolt";
  }

  // Ethernet: eth*, eno*, enp* con tipo ethernet/wired o patrón estándar
  // REGLA: enN solo cuenta si tiene tipo Ethernet
  if (
    nombre.startsWith("eth") ||
    nombre.startsWith("eno") ||
    nombre.startsWith("enp") ||
    tipo === "ethernet" ||
    tipo === "wired"
  ) {
    return "ethernet";
  }

  // Patrón estándar enN: requiere tipo explícito
  if (/^en\d+$/.test(nombre) && (tipo === "ethernet" || tipo === "wired")) {
    return "ethernet";
  }

  return null;
}

export function enlacesPorCable(interfaces: readonly InterfazRed[]): EnlaceCable[] {
  const resultados: EnlaceCable[] = [];

  for (const inf of interfaces) {
    if (!inf.activa) continue;
    const ip = inf.ipv4;
    if (!esIpv4Valida(ip)) continue;
    if (!ip) continue;

    if (esLocalhost(ip)) continue;

    const tipoCable = clasificarInterfaz(inf);
    if (!tipoCable) continue;

    const esApi = esApipa(ip);
    // Excluir APIPA (169.254.*) salvo que sea usb-red o thunderbolt
    if (esApi && tipoCable !== "usb-red" && tipoCable !== "thunderbolt") {
      continue;
    }

    let puntoAPunto = tipoCable === "usb-red" || tipoCable === "thunderbolt";
    if (tipoCable === "ethernet" && inf.tieneVecino) {
      puntoAPunto = true;
    }

    resultados.push({
      interfaz: inf.nombre,
      tipo: tipoCable,
      velocidadMbps: typeof inf.velocidadMbps === "number" ? inf.velocidadMbps : null,
      ipv4: ip,
      puntoAPunto,
    });
  }

  // Ordenar: mayor velocidad primero (null al final), luego nombre
  resultados.sort((a, b) => {
    const velA = a.velocidadMbps;
    const velB = b.velocidadMbps;

    if (velA !== null && velB !== null) {
      if (velB !== velA) {
        return velB - velA; // Mayor velocidad primero
      }
    } else if (velA !== null && velB === null) {
      return -1; // Con velocidad antes que null
    } else if (velA === null && velB !== null) {
      return 1;
    }

    return a.interfaz.localeCompare(b.interfaz);
  });

  return resultados;
}

export function velocidadEfectivaMbps(e: EnlaceCable): number {
  const base =
    e.velocidadMbps ??
    (e.tipo === "thunderbolt" ? 10000 : e.tipo === "ethernet" ? 1000 : 480);
  return Math.round(base * 0.6);
}
