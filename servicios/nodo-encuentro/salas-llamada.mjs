export function crearSalasLlamada({ maxSalas = 200, maxPorSala = 12, maxTexto = 64000, maxPorSegundo = 60, ahora = Date.now } = {}) {
  const salas = new Map();
  const connectionToSala = new WeakMap();
  const rateLimit = new Map();

  const salaValida = /^ll-[a-f0-9]{32,64}$/;

  function limpiarRateLimit(conexion) {
    const entrada = rateLimit.get(conexion);
    if (!entrada) return;
    const [, ventana] = entrada;
    if (ahora() - ventana > 1000) {
      rateLimit.delete(conexion);
    }
  }

  function salir(conexion) {
    const sala = connectionToSala.get(conexion);
    if (sala === undefined) return;
    const conexiones = salas.get(sala);
    if (conexiones) {
      conexiones.delete(conexion);
      if (conexiones.size === 0) {
        salas.delete(sala);
      }
    }
    connectionToSala.delete(conexion);
    rateLimit.delete(conexion);
  }

  function comprobarRateLimit(conexion) {
    limpiarRateLimit(conexion);
    const entrada = rateLimit.get(conexion);
    if (!entrada) {
      rateLimit.set(conexion, [1, ahora()]);
      return true;
    }
    const [cuenta, ventana] = entrada;
    if (ahora() - ventana > 1000) {
      rateLimit.set(conexion, [1, ahora()]);
      return true;
    }
    if (cuenta >= maxPorSegundo) {
      return false;
    }
    entrada[0] = cuenta + 1;
    return true;
  }

  return {
    entrar(sala, conexion) {
      if (!salaValida.test(sala)) {
        return { ok: false, motivo: "Sala inválida" };
      }
      const anterior = connectionToSala.get(conexion);
      if (anterior === sala) {
        return { ok: true };
      }
      const liberaSala = anterior !== undefined && salas.get(anterior)?.size === 1;
      if (!salas.has(sala) && salas.size - (liberaSala ? 1 : 0) >= maxSalas) {
        return { ok: false, motivo: "Límite de salas alcanzado" };
      }
      const existente = salas.get(sala);
      if (existente && existente.size >= maxPorSala) {
        return { ok: false, motivo: "Límite de conexiones por sala alcanzado" };
      }
      if (anterior !== undefined) {
        salir(conexion);
      }
      let conexiones = salas.get(sala);
      if (!conexiones) {
        conexiones = new Set();
        salas.set(sala, conexiones);
      }
      conexiones.add(conexion);
      connectionToSala.set(conexion, sala);
      return { ok: true };
    },
    salir,
    difundir(conexion, texto) {
      if (typeof texto !== "string" || texto.length > maxTexto || !texto.startsWith('{"t":"sob"')) {
        return [];
      }
      if (!comprobarRateLimit(conexion)) {
        return [];
      }
      const sala = connectionToSala.get(conexion);
      if (!sala) {
        return [];
      }
      const conexiones = salas.get(sala);
      if (!conexiones) {
        return [];
      }
      const destino = [];
      for (const c of conexiones) {
        if (c !== conexion) {
          destino.push(c);
        }
      }
      return destino;
    },
    presencia(sala) {
      const conexiones = salas.get(sala);
      return conexiones ? conexiones.size : 0;
    },
    miembros(sala) {
      const conexiones = salas.get(sala);
      return conexiones ? [...conexiones] : [];
    },
    salaDe(conexion) {
      return connectionToSala.get(conexion);
    },
  };
}