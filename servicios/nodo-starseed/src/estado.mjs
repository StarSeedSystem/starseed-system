// Estado del nodo en SQLite: qué hay creado, lo que lleva gastado y qué Semillas tiene apartadas. Si el nodo se
// reinicia a mitad de algo, aquí está escrito qué quedó pendiente.
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";

export function abrirEstado(ruta) {
  if (ruta !== ":memory:") mkdirSync(dirname(ruta), { recursive: true, mode: 0o750 });
  const db = new DatabaseSync(ruta);
  db.exec(`
    pragma journal_mode = wal; pragma foreign_keys = on; pragma busy_timeout = 4000;
    create table if not exists recursos (
      id text primary key, cuenta text not null, tipo text not null, nombre text not null, config text not null,
      estado text not null, motivo text, proyecto integer not null unique,
      acumulado real not null default 0, gastado real not null default 0, salida_vista integer not null default 0,
      medido integer not null, actividad integer not null, creado integer not null,
      bolsa text, bolsa_cantidad real, bolsa_desde integer, bolsa_clave text, turno integer not null default 0
    );
    create index if not exists recursos_cuenta on recursos (cuenta);
    create table if not exists por_cerrar (reserva text primary key, gasto real not null);
    create table if not exists archivos (
      cuenta text not null, ruta text not null, trozo text not null, bytes integer not null, tipo text not null, huella text not null,
      cifrado integer not null default 0, enlace text unique, modificado integer not null, primary key (cuenta, ruta)
    );
    create table if not exists eventos (n integer primary key autoincrement, cuenta text not null, t integer not null, que text not null);
    create index if not exists eventos_cuenta on eventos (cuenta, n desc);
  `);
  const consultas = new Map();
  const q = (sql) => {
    if (!consultas.has(sql)) consultas.set(sql, db.prepare(sql));
    return consultas.get(sql);
  };
  const leer = (f) => (f ? { ...f, config: JSON.parse(f.config) } : null);
  return {
    db,
    q,
    recurso: (id) => leer(q("select * from recursos where id = ?").get(id)),
    recursosDe: (cuenta) => q("select * from recursos where cuenta = ? order by creado").all(cuenta).map(leer),
    recursos: () => q("select * from recursos order by creado").all().map(leer),
    cambiar(id, campos) {
      const k = Object.keys(campos);
      q(`update recursos set ${k.map((c) => `${c} = ?`).join(", ")} where id = ?`).run(...k.map((c) => (c === "config" ? JSON.stringify(campos[c]) : campos[c])), id);
    },
    anotar(cuenta, que, t = Date.now()) {
      q("insert into eventos (cuenta, t, que) values (?, ?, ?)").run(cuenta, t, que);
      q("delete from eventos where cuenta = ? and n not in (select n from eventos where cuenta = ? order by n desc limit 200)").run(cuenta, cuenta);
    },
    cerrar: () => db.close(),
  };
}
