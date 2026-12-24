// VPN1223F · Quién puede salir por este nodo. Estado en un JSON y, para el lado con permisos de administración, una lista
// mínima (`altas.txt`: ip, clave pública, clave compartida y fin) que `nodo-vpn.sh sincronizar` vuelve a comprobar entera.
// Una invitación no abre nada: solo deja pedir. Entra quien la persona dueña aprueba, y sale en cuanto lo quita.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const TOPE_PERSONAS = 20;
export const TOPE_DUENO = 20;
export const INVITACION_MS = 7 * 86_400_000;
const DIA = 86_400_000;
const CLAVE = /^[A-Za-z0-9+/]{42}[AEIMQUYcgkosw048]=$/;

export class Rechazo extends Error {
  constructor(codigo, mensaje) { super(mensaje); this.codigo = codigo; }
}
const huella = (c) => createHash("sha256").update(c).digest("hex");
const corto = (x, n) => (typeof x === "string" ? x : "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, n);

export function crearAccesos({ dir, dueno, ahora = () => Date.now() }) {
  const archivo = join(dir, "accesos.json");
  let d = { v: 1, invitaciones: [], accesos: [] };
  try { d = JSON.parse(readFileSync(archivo, "utf8")); } catch (e) { if (e.code !== "ENOENT") throw e; } // un estado dañado no se pisa

  const escribir = (nombre, texto) => {
    writeFileSync(join(dir, `${nombre}.nuevo`), texto, { mode: 0o600 });
    renameSync(join(dir, `${nombre}.nuevo`), join(dir, nombre));
  };
  const vigente = (a) => !a.hasta || a.hasta > ahora();
  function guardar() {
    escribir("accesos.json", JSON.stringify(d));
    escribir("altas.txt", d.accesos.filter((a) => a.estado === "activo" && vigente(a)).map((a) => `${a.ip} ${a.publica} ${a.compartida} ${a.hasta ? Math.floor(a.hasta / 1000) : 0}\n`).join(""));
  }
  function limpiar() {
    const antes = d.accesos.length + d.invitaciones.length;
    d.invitaciones = d.invitaciones.filter((i) => i.caduca > ahora());
    d.accesos = d.accesos.filter(vigente);
    if (d.accesos.length + d.invitaciones.length !== antes) guardar();
  }
  const esDueno = (c) => c === dueno;
  const soloDueno = (c) => { if (!esDueno(c)) throw new Rechazo(403, "Solo puede hacerlo quien lleva este nodo."); };
  const buscar = (id) => { const a = d.accesos.find((x) => x.id === id); if (!a) throw new Rechazo(404, "Ese acceso ya no existe."); return a; };
  const fin = (dias) => (dias ? ahora() + dias * DIA : null);
  function ipLibre(mia) {
    const red = mia ? "10.84.2" : "10.84.1";
    for (let i = 2; i < 255; i++) if (!d.accesos.some((a) => a.ip === `${red}.${i}`)) return `${red}.${i}`;
    throw new Rechazo(409, "No quedan sitios libres.");
  }

  return {
    esDueno,
    /** Cada quien ve lo suyo; quien lleva el nodo ve también a quién ha dejado entrar. Nunca salen claves privadas ni compartidas. */
    ver(cuenta, usoDe = () => null) {
      limpiar();
      const mio = esDueno(cuenta);
      const ficha = (a) => ({ id: a.id, nombre: a.nombre, aparato: a.aparato, estado: a.estado, hasta: a.hasta, ip: a.ip || null });
      return {
        dueno: mio,
        accesos: d.accesos.filter((a) => a.cuenta === cuenta).map((a) => ({ ...ficha(a), publica: a.publica || null })), // la pública: para reconocer este aparato
        ...(mio && {
          personas: d.accesos.filter((a) => a.cuenta !== cuenta).map((a) => ({ ...ficha(a), correo: a.correo, uso: a.publica ? usoDe(a.publica) : null })),
          invitaciones: d.invitaciones.map(({ id, nombre, dias, caduca }) => ({ id, nombre, dias, caduca })),
        }),
      };
    },
    invitar(cuenta, { nombre, dias }) {
      soloDueno(cuenta);
      limpiar();
      const n = corto(nombre, 40);
      if (!n) throw new Rechazo(400, "Pon el nombre de la persona.");
      if (![0, 1, 7, 30, 90].includes(dias)) throw new Rechazo(400, "Esa duración no vale.");
      if (d.invitaciones.length + d.accesos.filter((a) => a.cuenta !== dueno).length >= TOPE_PERSONAS) throw new Rechazo(409, `Hay sitio para ${TOPE_PERSONAS} personas. Quita alguna antes.`);
      const codigo = randomBytes(16).toString("base64url");
      d.invitaciones.push({ id: randomUUID(), huella: huella(codigo), nombre: n, dias, caduca: ahora() + INVITACION_MS });
      guardar();
      return { codigo };
    },
    pedir({ cuenta, correo }, { codigo, aparato }) {
      limpiar();
      const mia = esDueno(cuenta);
      let inv = null;
      if (mia) {
        if (d.accesos.filter((a) => a.cuenta === dueno).length >= TOPE_DUENO) throw new Rechazo(409, "Quita antes alguno de tus aparatos.");
      } else {
        inv = d.invitaciones.find((i) => i.huella === huella(corto(codigo, 60)));
        if (!inv) throw new Rechazo(404, "Esa invitación no existe, ya se usó o ha caducado.");
        d.invitaciones = d.invitaciones.filter((i) => i !== inv);
      }
      const a = { id: randomUUID(), cuenta, correo: corto(correo, 120), nombre: inv ? inv.nombre : "Yo", dias: inv ? inv.dias : 0, aparato: corto(aparato, 40) || "Un aparato", estado: mia ? "aprobado" : "pendiente", hasta: null, creado: ahora() };
      d.accesos.push(a);
      guardar();
      return { id: a.id, estado: a.estado };
    },
    aprobar(cuenta, id) {
      soloDueno(cuenta);
      const a = buscar(id);
      if (a.estado === "pendiente") { a.estado = "aprobado"; a.hasta = fin(a.dias); guardar(); }
      return {};
    },
    /** La clave privada nace y se queda en el aparato. Repetirlo mueve el acceso a otro aparato: el anterior deja de entrar. */
    activar(cuenta, { id, publica }) {
      limpiar();
      const a = buscar(id);
      if (a.cuenta !== cuenta) throw new Rechazo(404, "Ese acceso ya no existe.");
      if (a.estado === "pendiente") throw new Rechazo(409, "Todavía no te han aprobado.");
      if (!CLAVE.test(publica || "")) throw new Rechazo(400, "La clave del aparato no vale.");
      if (d.accesos.some((x) => x !== a && x.publica === publica)) throw new Rechazo(409, "Esa clave ya está en uso.");
      Object.assign(a, { estado: "activo", publica, compartida: randomBytes(32).toString("base64"), ip: a.ip || ipLibre(esDueno(cuenta)) });
      guardar();
      return { ip: a.ip, compartida: a.compartida };
    },
    quitar(cuenta, id) {
      const a = d.accesos.find((x) => x.id === id);
      if (a ? !esDueno(cuenta) && a.cuenta !== cuenta : !esDueno(cuenta)) throw new Rechazo(404, "Ese acceso ya no existe.");
      d.accesos = d.accesos.filter((x) => x.id !== id);
      d.invitaciones = d.invitaciones.filter((x) => x.id !== id);
      guardar();
      return {};
    },
    guardar,
  };
}
