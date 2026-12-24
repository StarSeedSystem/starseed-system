# Economía de Granos y Semillas (ECO1224)

Contrato de las ecuaciones que convierten gramos en Granos, Granos en Semillas y Semillas en servicios.
Código: `src/lib/economia/` (módulo puro, sin red ni disco). Estado: ecuaciones y pruebas; **nada conectado
a la base ni a las pantallas**. No es asesoría legal ni fiscal.

## Acuerdos que respeta

De `architecture/servidores-starseed-semillas-1223.md`: las Semillas no se venden ni se cambian por dinero, las
compradas no caducan, nunca compran votos, alcance ni reputación, y las ganadas en el Café caducan a los 12 meses y
tienen tope mensual (500).

**Aprobado por Maggasukha (2026-12-24, 00:39 UTC):** la Semilla se ata a una canasta de 40 % dólar, 30 % euro y 30 % peso
mexicano, y empieza en 100 Semillas = 1 USD. Sustituye al «100 Semillas = 1 USD, fijo» del contrato SEM1223. Solo
aprueba el ancla: el respaldo, el colchón, la ventaja y las tarifas siguen siendo propuestas.

## Ecuaciones

| Qué | Ecuación | Función |
|---|---|---|
| Valor de la Semilla en USD | `V(t) = 0,01 · Σ peso · cambio(0) / cambio(t)` | `valorSemilla` |
| Coste del gramo servido | `c = precio por kilo / 1000 / (1 − merma)` | `costeGramo` |
| Valor de 1 Grano | `g = respaldo · c` | `valorGrano` |
| Grano a Semillas | `g · (1 + ventaja) / V` | `semillasPorGrano` |
| Grano A a Grano B | `gA / gB · (1 − diferencial)` | `granoPorGrano` |
| Ventaja máxima sin pérdida | `1 / parteServicio − 1` | `ventajaMaxima` |
| Precio de la bebida con IVA | `(ingredientes + envase + fijos + Granos·(1+colchón)) / (1 − comisión·(1+IVA) − crecimiento) · (1+IVA)` | `cuentaBebida` |
| Resultado del mes | contribución de la mezcla − gastos fijos | `cuentaMes` |
| Bebida y mes con todos los factores | añade cargas, desgaste, no cobradas, descuentos, domicilio e ISR | `bebidaRealista`, `mesRealista` |
| Subida de carta para crecer | `(n·coste + fijos)(1 − ISR) / (n·(neto·(1 − ISR) − crecimiento·sinIVA)) − 1` | `mesRealista().subidaPrecio` |
| Local nuevo, mes a mes | caja con inversión, arranque y temporada; ISR sobre lo acumulado | `planLocal` |
| Tarifa de un servicio | `coste / ocupación / parteServicio / V` | `tarifaServicio` |
| Precio de referencia | media con vida media de 3 meses, ±8 % al mes | `referencia` |
| Cobertura | `min(1, reserva / deuda)` | `factorCobertura` |

`parteServicio = 1 − mantenimiento − reserva − desarrollo − crecimiento − comisión`. 1 gramo servido = 1 Grano de ese
ingrediente; el agua no da Granos. Un litro se trata como un kilo (leche y avena pesan alrededor de un 3 % más).
Los gastos fijos se reparten por tiempo de barra; la prueba válida es el mes entero, no una bebida suelta.

## Valores de partida (`parametros.ts`, 23-12-2026)

- Canasta 40 % USD, 30 % EUR, 30 % MXN. 1 USD = 20,045 MXN = 0,9365 EUR ([Frankfurter](https://frankfurter.dev)).
- Respaldo 7 %, colchón 15 %, ventaja 10 % (máxima 44,3 %), diferencial 1 %, mitad de la reserva en ingrediente ya comprado.
- Servicios: mantenimiento 10 %, reserva 5 %, desarrollo 10 %, crecimiento 30 %, comisión 4,06 %; los servidores contratados enteros
  se usan el 30 % del tiempo y el resto también se paga.
- Factores de México (`FACTORES_MX`). Con fuente: cargas del 35 %, ISR del 30 %, comisión a domicilio de hasta 30 % y rangos de
  inversión y arranque. Supuestos: sueldos, renta exacta, 84 meses de vida, 3 % de no cobradas, 3 % de descuentos, 10 % a domicilio y temporada.
- **Supuestos que faltan por sustituir:** recetas, carta, ventas y gastos del Café; comisión en España; nodo con GPU propia.
  Los precios de ingredientes son de menudeo o guía pública, no de las compras del Café.

## Resultados que fijan las pruebas

- Cuenta que manda, México con todos los factores y 3.000 bebidas al mes: quedan 13.637 MXN (7,2 % sin IVA), equilibrio en 2.487
  bebidas y +9,1 % de carta para apartar el 12 %. Sin Granos quedaría el 8,5 %: los Granos no sustituyen a revisar precios o ventas. Con respaldo del 50 % ya hay pérdida (−1.816 MXN).
- Local nuevo: hacen falta 697.534 MXN; primer mes sin pérdida el 8 e inversión recuperada en el 39.
- Cuenta simple anterior, sin esos factores (`cuentaMes`): 14,3 % y equilibrio en 2.288. Era demasiado optimista.
- Reserva con los precios reales de 2016 a 2026 (café, cacao, azúcar): nunca por debajo de lo prometido.
- 2.000 futuros de 60 meses con uso del 15 % mensual: sin colchón falta alguna vez en el 85 % (café) y 88,6 % (cacao);
  con colchón e ingrediente guardado, 0 %. Con uso lento (3 %), cacao 4,65 %: la cobertura baja el valor para todos.
- Tarifas de `src/lib/servidores-starseed/tarifas.ts` por debajo de la calculada: almacén (0,9; hacen falta 1,6), disco (12; 15),
  GPU de 24 GB (90; 218), GPU de 80 GB (300; 706) y procesador si es dedicado (1,5; 13). La salida de datos está muy por encima (2; 0,27).

## Una bebida, una hora (`habitual.ts`)

Regla de Maggasukha (24-12): una bebida promedio, pasada de Granos a Semillas, da alrededor de 1 hora de servidor.
Servidor de esa hora (`SERVIDOR_HORA`): 2 procesadores compartidos y 4 GB. Tarifa propuesta (`TARIFAS`): 5,42 Semillas la hora.
Maggasukha aprobó esta base el 24-12 como promedios para las pruebas, ajustables después; no autoriza cobros reales ni migraciones.

| Con la carta de ejemplo | 1 bebida | 1 al día, un mes | 2 al día, un mes |
|---|---|---|---|
| Semillas | 5,5 | 165 | 331 |
| Horas de servidor | 1,02 | 30,5 (1 al día) | 61 (2 al día) |
| O almacén durante un mes | 3,4 GB | 103 GB | 207 GB |
| O servidor dedicado (2 procesadores y 8 GB) | 6,3 min | 3,2 h | 6,3 h |
| O GPU de 24 GB | 1,5 min | 46 min | 1,5 h |

- Se bajaron las Semillas por bebida (de 21,5 a 5,5) y no se subió la tarifa: con 9,8 Semillas por bebida habría que cobrar unas 9,7 la hora,
  casi el doble de la tarifa calculada, y quien compra Semillas pagaría de más. Al Café le quedaría el 6,2 % en vez del 7,2 %.
- **Regla:** si la ventaja no supera el colchón, el dinero apartado paga la tarifa entera, con mantenimiento y ampliación.
- La hora es la media de la mezcla: de 36 minutos (espresso) a casi 2 horas (avena, elixir). Tope mensual propuesto: 500 Semillas.
- Los tres niveles anteriores (Generoso, Equilibrado y Prudente) quedaron rechazados y ya no están en el código.

## Límites de uso

- Granos y Semillas solo pagan cosas de StarSeed y de afiliados con contrato, y nunca se convierten en dinero. Referencias:
  [LRITF art. 24](https://mley.mx/LRITF/articulo/24/) y [MiCA art. 4](https://www.esma.europa.eu/publications-and-data/interactive-single-rulebook/mica/article-4-offers-public-crypto-assets-other).
- Intercambio entre personas: apagado hasta consultar a un abogado.
- Ningún agente cambia un valor solo: propone, se simula y lo aprueba una persona.

## Propuesta de datos (sin migración ni aplicar)

- `economia_parametros` (clave, valor, desde, autor, motivo, aprobado_por): un cambio es una fila nueva; se puede volver atrás.
- `economia_precios` (ingrediente o divisa, fecha, precio, divisa, fuente).
- `granos_lotes` (persona, ingrediente, cantidad, restante, valor al darse, caduca) y `granos_movimientos` (solo añadir).
- Escritura solo por funciones del servidor. **Antes de encender los Granos hay que cerrar las políticas `own wallet` y
  `own ledger`:** hoy son `ALL` para el dueño y dejan escribir el propio saldo.

## Fuentes

- Series: FRED [café](https://fred.stlouisfed.org/series/PCOFFOTMUSDM), [cacao](https://fred.stlouisfed.org/series/PCOCOUSDM),
  [azúcar](https://fred.stlouisfed.org/series/PSUGAISAUSDM), [MXN](https://fred.stlouisfed.org/series/DEXMXUS), [EUR](https://fred.stlouisfed.org/series/DEXUSEU).
- Ingredientes: [materia prima](https://lifinegocios.com/materia-prima-de-una-cafeteria-que-necesito-para-iniciar/), [leche](https://www.cronica.com.mx/nacional/2026/08/25/profeco-compara-precios-de-la-leche-encuentra-diferencias-de-hasta-20-pesos-por-litro/),
  [cacao](https://eledenmx.com/productos/superfoods/cacao-en-polvo-100-natural), [matcha, maca y hongos](https://www.granelvital.mx/).
- Local: [carta en México](https://cafeteriamos.com/blog/cuanto-cuesta-un-cafe-en-mexico), [gastos fijos](https://www.polotab.com/blog/serie-lanza-tu-cafeteria-2-el-plan-financiero-de-la-inversion-al-punto-de-equilibrio),
  [España](https://cafedeespecialidad.com.es/articulo/margen-beneficio-cafeteria), [comisiones](https://terminalfintech.com/cuanto-cuesta-aceptar-tarjetas-en-mexico-comisiones-de-todas-las-terminales/).
- Servidores: [Hetzner](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/), [RunPod](https://www.runpod.io/pricing), [luz](https://www.globalpetrolprices.com/Mexico/electricity_prices/).
- Factores: [salario mínimo 2027](https://blog.alegra.com/mexico/salario-minimo-2027/), [costo patronal](https://praxiumconsultores.com/blog/costo-de-un-empleado-con-salario-minimo-2026-para-el-patron),
  [inversión](https://www.americanindustrialmagazine.com/blogs/negocios/cuanto-cuesta-abrir-una-cafeteria-en-mexico-2026-desglose), [arranque](https://www.americanindustrialmagazine.com/blogs/negocios/punto-de-equilibrio-de-una-cafeteria-cuantos-cafes-vender-al-dia),
  [ISR](https://siemprealdia.co/mexico/fiscal/calculo-isr-en-resico-para-personas-morales/), [domicilio](https://www.uber.com/es-MX/newsroom/uber-eats-comisiones-para-pymes-mexico).
