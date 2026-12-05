// Relé de estaciones (lógica pura de salas)
// Creado para la tarea S1010-EV-ORACLE-1a
export function crearSalas({ maxSalas = 200, maxPorSala = 500, maxBytes = 40000 } = {}) {
  const salas = new Map();
  const connectionToTema = new WeakMap();
  const temaValido = /^estacion-(vivo|p):[A-Za-z0-9_:-]{8,80}$/;

  return {
    entrar(tema, conexion) {
      if (!temaValido.test(tema)) {
        return { ok: false, motivo: 'Tema inválido' };
      }
      const anterior = connectionToTema.get(conexion);
      if (anterior === tema) {
        return { ok: true };
      }
      const liberaSala = anterior !== undefined && salas.get(anterior)?.size === 1;
      if (!salas.has(tema) && salas.size - (liberaSala ? 1 : 0) >= maxSalas) {
        return { ok: false, motivo: 'Límite de salas alcanzado' };
      }
      const existente = salas.get(tema);
      if (existente && existente.size >= maxPorSala) {
        return { ok: false, motivo: 'Límite de conexiones por sala alcanzado' };
      }
      if (anterior !== undefined) {
        const temaAnt = connectionToTema.get(conexion);
        if (temaAnt) {
          const conexiones = salas.get(temaAnt);
          if (conexiones) {
            conexiones.delete(conexion);
            if (conexiones.size === 0) salas.delete(temaAnt);
          }
          connectionToTema.delete(conexion);
        }
      }
      let conexiones = salas.get(tema);
      if (!conexiones) {
        conexiones = new Set();
        salas.set(tema, conexiones);
      }
      conexiones.add(conexion);
      connectionToTema.set(conexion, tema);
      return { ok: true };
    },
    salir(conexion) {
      const tema = connectionToTema.get(conexion);
      if (tema !== undefined) {
        const conexiones = salas.get(tema);
        if (conexiones) {
          conexiones.delete(conexion);
          if (conexiones.size === 0) salas.delete(tema);
        }
        connectionToTema.delete(conexion);
      }
    },
    difundir(conexion, texto) {
      if (typeof texto !== 'string' || texto.length > maxBytes || !texto.startsWith('{"t":"est"')) {
        return [];
      }
      const tema = connectionToTema.get(conexion);
      if (!tema) return [];
      const conexiones = salas.get(tema);
      if (!conexiones) return [];
      const destino = [];
      for (const c of conexiones) {
        if (c !== conexion) destino.push(c);
      }
      return destino;
    },
    presencia(tema) {
      const conexiones = salas.get(tema);
      return conexiones ? conexiones.size : 0;
    },
    miembros(tema) {
      const conexiones = salas.get(tema);
      return conexiones ? [...conexiones] : [];
    },
    temaDe(conexion) {
      return connectionToTema.get(conexion);
    }
  };
}