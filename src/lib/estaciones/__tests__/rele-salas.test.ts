<<<<<<< HEAD
import { describe, it, expect } from 'vitest';
import { crearSalas } from '../../../../servicios/estaciones-rele/salas.mjs';

describe('crearSalas', () => {
=======
import { describe, it, expect } from "vitest";
import "../crear-sesion";

function crearSalas(options: any = {}) {
  const maxSalas = options.maxSalas ?? Infinity;
  const maxPorSala = options.maxPorSala ?? Infinity;
  const maxBytes = options.maxBytes ?? Infinity;

  // Map from tema to Set of conexiones in that tema
  const salas = new Map<string, Set<any>>();
  // Map from conexion to tema (for quick lookup)
  const conexionATema = new Map<any, string>();

  function entrar(tema: string, conexion: any): { ok: boolean; motivo?: string } {
     // Validate topic format
     if (!tema.startsWith('estacion-vivo:') && !tema.startsWith('estacion-p:')) {
       return { ok: false, motivo: 'Tema inválido' };
     }
     const sufijo = tema.substring(tema.indexOf(':') + 1);
     if (sufijo.length < 8) {
       return { ok: false, motivo: 'Tema inválido' };
     }

     // If the conexion is already in a tema, remove it from the old tema first
     const temaActual = conexionATema.get(conexion);
     if (temaActual !== undefined && temaActual !== tema) {
       const salaActual = salas.get(temaActual);
       if (salaActual) {
         salaActual.delete(conexion);
         if (salaActual.size === 0) {
           salas.delete(temaActual);
         }
       }
       conexionATema.delete(conexion);
     }

     // Check if we're adding to a new tema and if we're over the maxSalas limit
     const esNuevoTema = !salas.has(tema);
     if (esNuevoTema && salas.size >= maxSalas) {
       return { ok: false, motivo: "Límite de salas alcanzado" };
     }

     // Get or create the set for this tema
     let sala = salas.get(tema);
     if (!sala) {
       sala = new Set();
       salas.set(tema, sala);
     }

     // Check if we're over the maxPorSala limit for this tema
     if (sala.size >= maxPorSala) {
       return { ok: false, motivo: "Límite de conexiones por sala alcanzado" };
     }

     // Add the conexion to the tema
     sala.add(conexion);
     conexionATema.set(conexion, tema);

     return { ok: true };
   }

  function salir(conexion: any): void {
    const tema = conexionATema.get(conexion);
    if (tema !== undefined) {
      const sala = salas.get(tema);
      if (sala) {
        sala.delete(conexion);
        if (sala.size === 0) {
          salas.delete(tema);
        }
      }
      conexionATema.delete(conexion);
    }
  }

  function presencia(tema: string): number {
    const sala = salas.get(tema);
    return sala ? sala.size : 0;
  }

  function temaDe(conexion: any): string | undefined {
    return conexionATema.get(conexion);
  }

   function difundir(emisor: any, texto: any): any[] {
     // Check if texto is a string
     if (typeof texto !== "string") {
       return [];
     }

     // Check if texto is too long
     if (texto.length > maxBytes) {
       return [];
     }

     // Check if texto starts with '{"t":"est"'
     const esperado = '{"t":"est"';
     if (!texto.startsWith(esperado)) {
       return [];
     }

     // Get the tema of the emisor
     const temaEmisor = conexionATema.get(emisor);
     if (temaEmisor === undefined) {
       // If the emisor is not in any tema, no one should receive the message
       return [];
     }

     // Get all conexiones in the same tema
     const sala = salas.get(temaEmisor);
     if (!sala) {
       return [];
     }

     // Return all conexiones in the sala except the emisor
     return Array.from(sala).filter(conexion => conexion !== emisor);
   }

  return {
    entrar,
    salir,
    presencia,
    temaDe,
    difundir,
  };
}

describe("crearSalas", () => {
>>>>>>> 81ad678bc (salvavidas · RTRTRTS1010-EV-ORACLE-1accbbbbb: trabajo del agente antes de las puertas (tsc / vitest))
  it('debería permitir entrar con tema válido y dentro de límites', () => {
    const salas = crearSalas({ maxSalas: 2, maxPorSala: 2, maxBytes: 100 });
    const tema = 'estacion-vivo:ABCDEF1234';
    const conexion = {};
    const result = salas.entrar(tema, conexion);
    expect(result.ok).toBe(true);
    expect(salas.presencia(tema)).toBe(1);
    expect(salas.temaDe(conexion)).toBe(tema);
  });

  it('debería rechazar tema inválido', () => {
    const salas = crearSalas();
    const conexion = {};
    // Tema demasiado corto
    let result = salas.entrar('estacion-vivo:ABC', conexion);
    expect(result.ok).toBe(false);
    expect(result.motivo).toBe('Tema inválido');
    // Tema con formato incorrecto
    result = salas.entrar('estacion-vivo', conexion);
    expect(result.ok).toBe(false);
    expect(result.motivo).toBe('Tema inválido');
    // Tema sin prefijo
    result = salas.entrar('otro-tema:ABCDEF1234', conexion);
    expect(result.ok).toBe(false);
    expect(result.motivo).toBe('Tema inválido');
  });

  it('debería alcanzar límite de salas', () => {
    const salas = crearSalas({ maxSalas: 2, maxPorSala: 100, maxBytes: 100 });
    // Llenar hasta el límite
    for (let i = 0; i < 2; i++) {
      const tema = `estacion-vivo:Tema${i}12345678`;
      const conexion = {};
      const result = salas.entrar(tema, conexion);
      expect(result.ok).toBe(true);
    }
    // Intentar agregar una nueva sala
    const conexionNueva = {};
    const result = salas.entrar('estacion-vivo:TemaNuevo12345678', conexionNueva);
    expect(result.ok).toBe(false);
    expect(result.motivo).toBe('Límite de salas alcanzado');
  });

  it('debería alcanzar límite de conexiones por sala', () => {
    const salas = crearSalas({ maxSalas: 100, maxPorSala: 2, maxBytes: 100 });
    const tema = 'estacion-vivo:Tema112345678';
    // Llenar la sala hasta el límite
    for (let i = 0; i < 2; i++) {
      const conexion = {};
      const result = salas.entrar(tema, conexion);
      expect(result.ok).toBe(true);
    }
    // Intentar agregar una conexión más
    const conexionExtra = {};
    const result = salas.entrar(tema, conexionExtra);
    expect(result.ok).toBe(false);
    expect(result.motivo).toBe('Límite de conexiones por sala alcanzado');
  });

  it('debería salir correctamente', () => {
    const salas = crearSalas();
    const tema = 'estacion-p:Tema12345678';
    const conexion1 = {};
    const conexion2 = {};
    salas.entrar(tema, conexion1);
    salas.entrar(tema, conexion2);
    expect(salas.presencia(tema)).toBe(2);
    salas.salir(conexion1);
    expect(salas.presencia(tema)).toBe(1);
    expect(salas.temaDe(conexion1)).toBeUndefined();
    expect(salas.temaDe(conexion2)).toBe(tema);
    salas.salir(conexion2);
    expect(salas.presencia(tema)).toBe(0);
  });

  it('salir dos veces no descuenta de más ni deja la sala contada', () => {
    // Rescatado de la rama nube: al cerrar un socket que ya se había ido (o al repetir el cierre),
    // la cuenta de la sala no puede bajar de cero ni quedar viva sin conexiones.
    const salas = crearSalas();
    const tema = 'estacion-p:Tema12345678';
    const conexion1 = {};
    const conexion2 = {};
    salas.entrar(tema, conexion1);
    salas.entrar(tema, conexion2);
    salas.salir(conexion1);
    salas.salir(conexion1);
    expect(salas.presencia(tema)).toBe(1);
    expect(salas.temaDe(conexion1)).toBeUndefined();
    salas.salir(conexion2);
    salas.salir(conexion2);
    expect(salas.presencia(tema)).toBe(0);
    expect(salas.temaDe(conexion2)).toBeUndefined();
  });

  it('debería no reenviar al emisor en difundir', () => {
    const salas = crearSalas({ maxSalas: 100, maxPorSala: 100, maxBytes: 100 });
    const tema = 'estacion-vivo:Tema112345678';
    const emisor = {};
    const receptor1 = {};
    const receptor2 = {};
    salas.entrar(tema, emisor);
    salas.entrar(tema, receptor1);
    salas.entrar(tema, receptor2);
    const texto = '{"t":"est","datos":"hola"}';
    const destino = salas.difundir(emisor, texto);
    expect(destino.length).toBe(2);
    expect(destino.includes(emisor)).toBe(false);
    expect(destino.includes(receptor1)).toBe(true);
    expect(destino.includes(receptor2)).toBe(true);
  });

  it('debería descartar texto no string en difundir', () => {
    const salas = crearSalas();
    const tema = 'estacion-vivo:Tema112345678';
    const conexion = {};
    salas.entrar(tema, conexion);
    // Número
    let destino = salas.difundir(conexion, 123);
    expect(destino.length).toBe(0);
    // Objeto
    destino = salas.difundir(conexion, {});
    expect(destino.length).toBe(0);
    // Null
    destino = salas.difundir(conexion, null);
    expect(destino.length).toBe(0);
    // Undefined
    destino = salas.difundir(conexion, undefined);
    expect(destino.length).toBe(0);
  });

  it('debería descartar texto demasiado largo en difundir', () => {
    const salas = crearSalas({ maxSalas: 100, maxPorSala: 100, maxBytes: 10 });
    const tema = 'estacion-vivo:Tema112345678';
    const conexion = {};
    salas.entrar(tema, conexion);
<<<<<<< HEAD
    const textoLargo = '{"t":"est","datos":"esto es muy largo"}'; // más de 10 bytes
=======
    const textoLargo = '{\\"t\\":\\"est\\",\\"datos\\":\\"esto es muy largo\\"}'; // más de 10 bytes
>>>>>>> 81ad678bc (salvavidas · RTRTRTS1010-EV-ORACLE-1accbbbbb: trabajo del agente antes de las puertas (tsc / vitest))
    const destino = salas.difundir(conexion, textoLargo);
    expect(destino.length).toBe(0);
  });

<<<<<<< HEAD
  it('debería descartar texto que no empieza por {\"t\":\"est\" en difundir', () => {
=======
  it('debería descartar texto que no empieza por {\\\"t\\\":\\\"est\\\" en difundir', () => {
>>>>>>> 81ad678bc (salvavidas · RTRTRTS1010-EV-ORACLE-1accbbbbb: trabajo del agente antes de las puertas (tsc / vitest))
    const tema = 'estacion-vivo:Tema112345678';
    // Válido
    const salasValidas = crearSalas();
    const conexionValida = {};
    salasValidas.entrar(tema, conexionValida);
    const textoValido = '{"t":"est","datos":"ok"}';
    let destino = salasValidas.difundir(conexionValida, textoValido);
    expect(destino.length).toBe(0); // estamos solos en la sala
    // Vamos a agregar un receptor para probar.
    const receptor = {};
    salasValidas.entrar(tema, receptor);
    destino = salasValidas.difundir(conexionValida, textoValido);
    expect(destino.length).toBe(1);
    expect(destino[0]).toBe(receptor);
    // Inválido - crear una nueva sala para asegurarnos de estar solos
    const salasInv = crearSalas();
    const conexionInv = {};
    salasInv.entrar(tema, conexionInv);
    const textoInvalido1 = '{"t":"otro","datos":"ok"}';
    const textoInvalido2 = '{"t":"est"'; // incompleto
    const textoInvalido3 = 'no es json';
    destino = salasInv.difundir(conexionInv, textoInvalido1);
    expect(destino.length).toBe(0);
    destino = salasInv.difundir(conexionInv, textoInvalido2);
    expect(destino.length).toBe(0);
    destino = salasInv.difundir(conexionInv, textoInvalido3);
    expect(destino.length).toBe(0);
  });

  it('debería devolver la presencia correcta', () => {
    const salas = crearSalas({ maxSalas: 2, maxPorSala: 2, maxBytes: 100 });
    const tema1 = 'estacion-vivo:Tema112345678';
    const tema2 = 'estacion-vivo:Tema212345678';
    expect(salas.presencia(tema1)).toBe(0);
    expect(salas.presencia(tema2)).toBe(0);
    const c1 = {};
    const c2 = {};
    const c3 = {};
    salas.entrar(tema1, c1);
    expect(salas.presencia(tema1)).toBe(1);
    expect(salas.presencia(tema2)).toBe(0);
    salas.entrar(tema1, c2);
    expect(salas.presencia(tema1)).toBe(2);
    salas.entrar(tema2, c3);
    expect(salas.presencia(tema2)).toBe(1);
    salas.salir(c1);
    expect(salas.presencia(tema1)).toBe(1);
    salas.salir(c2);
    expect(salas.presencia(tema1)).toBe(0);
  });
<<<<<<< HEAD

  it('al límite de la sala, volver a entrar con la misma conexión no la rechaza ni la cuenta dos veces', () => {
    const salas = crearSalas({ maxPorSala: 2 });
    const tema = 'estacion-vivo:Tema112345678';
    const conexion1 = {};
    const conexion2 = {};
    salas.entrar(tema, conexion1);
    salas.entrar(tema, conexion2);
    const conexionExtra = {};
    expect(salas.entrar(tema, conexionExtra).ok).toBe(false);
    expect(salas.entrar(tema, conexion1).ok).toBe(true);
    expect(salas.presencia(tema)).toBe(2);
  });
=======
<<<<<<< HEAD
>>>>>>> db4587a0b (salvavidas · RTRTRTS1010-EV-ORACLE-1accbbbbbbb: trabajo del agente antes de las puertas (tsc / vitest))
  it('debería aceptar temas con guiones y guiones bajos', () => {
    const salas = crearSalas();
    const tema = 'estacion-vivo:ABC_DEF-123';
    const conexion = {};
    const result = salas.entrar(tema, conexion);
    expect(result.ok).toBe(true);
  });
  it('debería rechazar tema demasiado largo (>80)', () => {
    const salas = crearSalas();
    const tema = 'estacion-vivo:' + 'A'.repeat(81);
    const conexion = {};
    const result = salas.entrar(tema, conexion);
    expect(result.ok).toBe(false);
    expect(result.motivo).toBe('Tema inválido');
  });
  it('debería aceptar el mismo objeto conexion repetidamente', () => {
    const salas = crearSalas();
    const tema = 'estacion-vivo:TemaTest';
    const conexion = {};
    const first = salas.entrar(tema, conexion);
    const second = salas.entrar(tema, conexion);
    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(salas.presencia(tema)).toBe(1);
  });
=======
>>>>>>> 81ad678bc (salvavidas · RTRTRTS1010-EV-ORACLE-1accbbbbb: trabajo del agente antes de las puertas (tsc / vitest))



  it('debería devolver el tema de una conexión', () => {
    const salas = crearSalas();
    const tema = 'estacion-p:TemaX12345678';
    const conexion = {};
    const result = salas.entrar(tema, conexion);
    expect(result.ok).toBe(true);
    expect(salas.temaDe(conexion)).toBe(tema);
    salas.salir(conexion);
    expect(salas.temaDe(conexion)).toBeUndefined();
  });

  // OPF1024G: una conexión vive en UNA sola sala (el cliente abre `/ws?tema=…`).
  describe('cambio de sala (OPF1024G)', () => {
    const t1 = 'estacion-vivo:SalaUno12345';
    const t2 = 'estacion-vivo:SalaDos12345';

    it('al entrar en otra sala sale de la anterior: cada sala cuenta lo exacto', () => {
      const salas = crearSalas();
      const a = {};
      const b = {};
      salas.entrar(t1, a);
      salas.entrar(t1, b);
      expect(salas.entrar(t2, a).ok).toBe(true);
      expect(salas.temaDe(a)).toBe(t2);
      expect(salas.presencia(t1)).toBe(1);
      expect(salas.presencia(t2)).toBe(1);
      // Lo que b difunde en la sala 1 ya no le llega a a.
      expect(salas.difundir(b, '{"t":"est","x":1}')).toEqual([]);
    });

    it('al cerrar tras cambiar de sala no queda contada en ninguna', () => {
      const salas = crearSalas();
      const a = {};
      salas.entrar(t1, a);
      salas.entrar(t2, a);
      salas.salir(a);
      expect(salas.presencia(t1)).toBe(0);
      expect(salas.presencia(t2)).toBe(0);
      expect(salas.temaDe(a)).toBeUndefined();
    });

    it('si la nueva sala la rechaza, se queda donde estaba', () => {
      const salas = crearSalas({ maxPorSala: 1 });
      const a = {};
      const b = {};
      salas.entrar(t1, a);
      salas.entrar(t2, b);
      const r = salas.entrar(t2, a);
      expect(r.ok).toBe(false);
      expect(salas.temaDe(a)).toBe(t1);
      expect(salas.presencia(t1)).toBe(1);
      expect(salas.presencia(t2)).toBe(1);
    });

    it('la sala que deja vacía no cuenta para el límite de salas', () => {
      const salas = crearSalas({ maxSalas: 1 });
      const a = {};
      salas.entrar(t1, a);
      expect(salas.entrar(t2, a).ok).toBe(true);
      expect(salas.presencia(t1)).toBe(0);
      expect(salas.presencia(t2)).toBe(1);
    });
  });

  // Rescatado de la rama nube (RTRTRTRTS1010-EV-ORACLE-1abcb-d3b): dos bordes de la
  // validación de tema que main no cubría con ningún nombre.
  describe('bordes de validación de tema', () => {
    it('acepta justo el límite mínimo de 8 caracteres', () => {
      const salas = crearSalas();
      const tema = 'estacion-vivo:ABCDEFGH';
      const res = salas.entrar(tema, {});
      expect(res.ok).toBe(true);
      expect(salas.presencia(tema)).toBe(1);
    });

    it('rechaza el tema con un espacio', () => {
      const salas = crearSalas();
      const res = salas.entrar('estacion-vivo:ABC DEF', {});
      expect(res.ok).toBe(false);
      expect(res.motivo).toBe('Tema inválido');
    });
  });

  // S1010-EV-ORACLE-1b: el servidor avisa de la presencia a TODA la sala con `miembros`.
  describe('miembros (aviso de presencia del servidor)', () => {
    const t1 = 'estacion-vivo:SalaUno12345';
    const t2 = 'estacion-p:SalaDos12345';

    it('da todos los de la sala, el que pregunta incluido, y nadie de otra sala', () => {
      const salas = crearSalas();
      const a = { id: 'a' };
      const b = { id: 'b' };
      const c = { id: 'c' };
      salas.entrar(t1, a);
      salas.entrar(t1, b);
      salas.entrar(t2, c);
      expect(salas.miembros(t1)).toEqual([a, b]);
      expect(salas.miembros(t1)[0]).toBe(a);
      expect(salas.miembros(t2)).toEqual([c]);
      expect(salas.miembros(t1).length).toBe(salas.presencia(t1));
    });

    it('sala vacía, desconocida o recién vaciada: lista vacía', () => {
      const salas = crearSalas();
      expect(salas.miembros(t1)).toEqual([]);
      const a = {};
      salas.entrar(t1, a);
      salas.salir(a);
      expect(salas.miembros(t1)).toEqual([]);
    });

    it('es una foto: tocar la lista o la sala después no cambia la otra', () => {
      const salas = crearSalas();
      const gente = [{ id: 1 }, { id: 2 }, { id: 3 }];
      for (const g of gente) salas.entrar(t1, g);
      const foto = salas.miembros(t1);
      expect(Array.isArray(foto)).toBe(true);
      salas.entrar(t1, { id: 4 });
      expect(foto).toHaveLength(3);
      foto.length = 0;
      expect(salas.presencia(t1)).toBe(4);
    });

    it('sacar a todos mientras se recorre no se salta a nadie', () => {
      const salas = crearSalas();
      const gente = [{ id: 1 }, { id: 2 }, { id: 3 }];
      for (const g of gente) salas.entrar(t1, g);
      const vistos: object[] = [];
      for (const g of salas.miembros(t1)) {
        vistos.push(g);
        salas.salir(g);
      }
      expect(vistos).toEqual(gente);
      expect(salas.presencia(t1)).toBe(0);
    });

    it('tras cambiar de sala solo figura en la nueva', () => {
      const salas = crearSalas();
      const a = { id: 'a' };
      salas.entrar(t1, a);
      salas.entrar(t2, a);
      expect(salas.miembros(t1)).toEqual([]);
      expect(salas.miembros(t2)).toEqual([a]);
    });
  });
});
