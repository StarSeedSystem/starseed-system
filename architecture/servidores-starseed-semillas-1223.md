# Servidores StarSeed y Semillas · fases 1 a 3, todo apagado (SEM1223)

Pedido por Maggasukha el 2026-12-23. Concepto completo: documento «Servidores StarSeed y Semillas» del proyecto.
Este contrato cubre solo lo construido: base, cartera y pantallas como simulador.

> **24-12:** las tablas ya están aplicadas y hay un nodo de prueba para una cuenta de prueba: `nodos-starseed-1224.md`. Para las
> demás cuentas todo sigue apagado como dice este contrato.

## 1. Lo que manda

- **Nada de esto limita StarSeed OS.** El programa sigue abierto y completo; los servidores son capacidad extra y opcional.
- **Propósito (se explica en pantalla):** todo el dinero recuperado se destina a mantener y desarrollar lo adquirido y
  todo StarSeed. Comercio justo, sin fines de lucro; la meta es dar Semillas gratuitas cada semana o cada mes.
  El texto vive en `textos.ts` y sale en «Qué es», en la cartera, junto al precio y antes de abrir algo.
- **100 Semillas = 1 USD de capacidad** como valor de partida; después sigue una canasta de 40 % dólar, 30 % euro
  y 30 % peso mexicano (Maggasukha, 24-12; la calcula `src/lib/economia`, PR 60). No se venden ni se cambian por dinero, ni entre personas.
- **Nunca compran** votos, alcance ni reputación. Las compradas no caducan.
- **Lo apagado se dice:** sin servidores no se inventan regiones ni capacidad, no se pide tarjeta, no hay lista de espera.

## 2. Interruptores

`src/lib/servidores-starseed/interruptores.ts`: general, uno por servicio y uno por región. Todos en `false`; la prueba
`servidores-starseed.test.ts` falla si alguien enciende uno. Encenderlos en el código solo cambia la pantalla: el gasto lo decide
`semillas_ajustes.encendidas` en la base de datos, que ningún aparato puede cambiar.

## 3. Tarifas

`tarifas.ts` lleva una **tarifa de ejemplo**, rotulada así en pantalla. La real saldrá de lo que cuesten los servidores.
Casos de control: grupo de 500 GB con una neurona de 2 procesadores y 4 GB y 10 h de GPU = 6.936,6 Semillas al mes siempre
encendida y 4.280,8 suspendiéndose (240 h); una hora de GPU de 24 GB con 8 procesadores y 16 GB ≈ 240. Son promedios para las
pruebas (Maggasukha, 24-12): una bebida media del Café ≈ 1 hora de 2 procesadores compartidos y 4 GB (5,42 Semillas).

## 4. Cartera

Migración `supabase/migrations/20261224100000_semillas_cartera.sql`. **Aplicada el 24-12-2026** con su sí; cada cambio nuevo pide
el sí de Maggasukha. Cada entrega es un lote con origen (`regalo`, `ganada`, `plan`, `comprada`) y caducidad.

- Se **aparta** el máximo antes de empezar (`semillas_reservar`), se **cobra lo medido** y vuelve el resto
  (`semillas_liquidar`; 0 cancela). Nunca se cobra más de lo apartado, y la misma clave no cobra dos veces.
- Se gasta primero lo que antes caduca; las compradas, al final.
- `semillas_movimientos` solo crece. El saldo es siempre la suma del historial.
- Los límites (`semillas_topes`: todo o por servicio, al día o al mes, en UTC) cuentan también lo apartado.
- Mover saldo es solo del servidor (`service_role`). La persona ve su cartera, pone sus límites y trae lo del Café.
- **Café:** `semillas_traer_cafe` calcula desde `recipe_preps`, que solo escribe el servidor (5 por preparación de otra
  persona), con tope de 500 al mes y sin arrastrar meses. No se usa `wallets.semillas`: no guarda de dónde vino cada una.

Pruebas en una base local: `supabase/pruebas/semillas_cartera.sql` y `semillas_cartera_concurrencia.sh` (1.000 gastos a la vez).

## 5. Dónde ejecutar

`abrir.ts` define cinco lugares: aquí, otra neurona, aquí con refuerzo, servidores StarSeed y automático. Los dos que gastan
salen apagados con su motivo. Entradas: clic derecho de la Biblioteca, del escritorio y del dock («Dónde ejecutar…»), y una
fila en «Abrir en…» del lanzador. La ventana la monta `app-globals.tsx` y no envía nada fuera.

## 6. Pantalla

`/servidores-starseed` (`?pestana=que-es|simulador|cartera|limites`). Registrada en dock (apagada), lanzador, Librería,
Funciones, buscador de Ajustes, «Servidores» y «Almacenes». Ninguna pantalla lee todavía la base de datos: saldos y gastos
son de ejemplo y lo dicen.

## 7. Lo que falta o hay que decidir

- Fases 4 a 8: medidor real, almacén, neuronas, ejecución y compras. Antes de vender: revisión legal y fiscal.
- Las tesorerías de grupo aún no están en la base: la cartera es solo de personas.
- Al cerrarse mal un trabajo, su reserva queda abierta hasta que alguien la liquide: lo hará el medidor de la fase 4.
- Hecho el 23-12, con el sí de Maggasukha: retirada la «Bolsa de la Semilla» simulada (precio variable en euros, curva y
  variación) de «Cartera», «Pulso económico» y los avisos del exocórtex. Ningún widget lee `seed_market`; la tabla sigue en la
  base, sin uso en el OS. El portal Nexus es otro repositorio y no se ha tocado.

## 8. Para qué usarlo (SEM1224)

`casos.ts` es la lista única de usos. Cada uno dice **primero cómo hacerlo gratis**, después cuándo compensa un servidor, y propone capas que se
encienden, se apagan y se ajustan una a una (clave `starseed.servidores.casos.v1`, con la cuenta). Elegir no contrata ni gasta nada. Copias, VPN y GPU
llevan «Próximamente» (`lista: false`) hasta que un nodo las ofrezca con Semillas.

Se ve en `/servidores-starseed?pestana=casos&caso=<id>`, en el paso `servidores-starseed` de la guía de introducción y, como sugerencia de una línea
(`SugerenciaServidor`), en Neuronas y en la VPN. Un uso nuevo es una entrada en `CASOS`; no se escriben precios a mano en las pantallas.
