import { SincroniaSala, EstadoCompartido } from "../sincronia-sala";

export interface BotCliente {
  id: string;
  sala: SincroniaSala;
  pasos: Array<{ accion: string; payload: unknown; timestamp: number }>;
}

export function crearBot(sala: SincroniaSala, id: string): BotCliente {
  return {
    id,
    sala,
    pasos: [],
  };
}

export async function botPaso(
  bot: BotCliente,
  accion: string,
  payload: unknown,
  timeoutMs = 5000
): Promise<void> {
  const inicio = Date.now();
  bot.pasos.push({ accion, payload, timestamp: inicio });

  return new Promise((resolve, reject) => {
    const intervalo = setInterval(() => {
      if (Date.now() - inicio > timeoutMs) {
        clearInterval(intervalo);
        reject(new Error(`Timeout en botPaso ${accion} para ${bot.id} tras ${timeoutMs}ms`));
        return;
      }
      try {
        bot.sala.aplicarEntrada(bot.id, accion, payload);
        clearInterval(intervalo);
        resolve();
      } catch {
      }
    }, 10);
  });
}

export async function botEspera(
  bot: BotCliente,
  condicion: () => boolean,
  timeoutMs = 3000,
  intervaloMs = 50
): Promise<void> {
  const inicio = Date.now();

  return new Promise((resolve, reject) => {
    const check = () => {
      if (condicion()) {
        resolve();
        return;
      }
      if (Date.now() - inicio > timeoutMs) {
        reject(
          new Error(
            `Timeout en botEspera para ${bot.id} tras ${timeoutMs}ms: condición no cumplida`
          )
        );
        return;
      }
      setTimeout(check, intervaloMs);
    };
    check();
  });
}

export async function botAsercion(
  bot: BotCliente,
  condicion: () => boolean,
  mensaje: string
): Promise<void> {
  if (!condicion()) {
    throw new Error(`Aserción fallida en ${bot.id}: ${mensaje}`);
  }
}

export function obtenerEstadoCompartido(bot: BotCliente): EstadoCompartido {
  return bot.sala.obtenerEstadoCompartido();
}

export function obtenerEstadoCliente(bot: BotCliente, clienteId: string) {
  return bot.sala.obtenerEstadoCliente(clienteId);
}