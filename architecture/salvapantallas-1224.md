# Salvapantallas y bloqueo automático · SAL1224

Pedido de Maggasukha (24-12): un interruptor en el Centro de Control para el bloqueo automático de la pantalla y su
tiempo, y un salvapantallas con opciones completas en Personalización. De fábrica: el fondo actual, sin capas oscuras ni
elementos del OS, con un reloj personalizable.

## Dónde está
- **Centro de Control** › Pantalla y rendimiento: bloqueo automático, tiempo, salvapantallas, «Ver ahora» (`control-rapido.tsx`).
- **Cuenta › Personalización** (`/cuenta?section=salvapantallas`): todo lo demás, con vista previa (`ajustes-salvapantallas.tsx`).
- Paleta de comandos: «Mostrar el salvapantallas». Desde código: `verSalvapantallas()`.

## Piezas
| Archivo | Papel |
|---|---|
| `src/lib/salvapantallas/config.ts` | Qué se guarda, valores de fábrica, saneado. Puro |
| `…/inactividad.ts` | `decidirFase` (normal, salvapantallas, apagada) y `mantenerDespierta`. Puro |
| `…/almacen.ts` · `archivos.ts` | Clave `starseed.salvapantallas.v1` (viaja con la cuenta) · videos, fotos y programas en IndexedDB de este aparato |
| `…/escenas.ts` · `hora.ts` | Ocho escenas en lienzo 2D · textos del reloj |
| `src/components/salvapantallas/salvapantallas-montaje.tsx` | Vigía del layout raíz: ligero; la pantalla se carga a demanda |
| `…/pantalla-salva.tsx` · `contenido-salva.tsx` | La pantalla · lo que se ve (lo mismo en la vista previa) |

## Reglas
1. **El diseño es de la cuenta; los tiempos, de cada neurona.** Una neurona puede llevar su diseño propio.
2. **De fábrica nada cambia a nadie:** salvapantallas apagado y «cuando decida el aparato».
3. **Nada se desmonta.** `html[data-salvapantallas]` oculta el OS con `visibility` y deja a la vista solo `[data-fondo-os]`.
   Un fondo nuevo va dentro de esa caja del layout; una capa oscura nueva lleva `data-telon="velo"`.
4. **No salta encima** de un video, una llamada, un directo, un control remoto, pantalla completa o un marco con el foco.
   Con él puesto, lo marcado con `data-aviso-urgente` (timbre, alarma) lo quita.
5. **Bloqueado no enseña nada:** widgets y apps pasan a fondo con reloj y no se puede tocar nada (`EVENTO_BLOQUEADO`).
6. **Nada de código ajeno dentro del OS:** los programas HTML corren en un marco `sandbox` sin origen; enlaces solo https.
7. El primer toque o tecla solo despierta: no pulsa lo que hay debajo.

## Límites, dichos en la pantalla
Una web no puede apagar el aparato ni cambiar su tiempo general. StarSeed pone la pantalla en negro y suelta el
`wakeLock` para que el sistema la apague; con el bloqueo apagado, lo mantiene. Solo con StarSeed abierto y a la vista.
Siguiente fase, con versión nueva de la app y permiso «Modificar ajustes del sistema»: cambiar el tiempo general en Android.
