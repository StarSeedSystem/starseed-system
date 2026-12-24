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
- Respaldo 6 %, colchón 15 %, ventaja 10 % (máxima 44,3 %), diferencial 1 %, mitad de la reserva en ingrediente ya comprado.
- Servicios: mantenimiento 10 %, reserva 5 %, desarrollo 10 %, crecimiento 30 %, comisión 4,06 %; los servidores contratados enteros
  se usan el 30 % del tiempo y el resto también se paga.
- Factores de México (`FACTORES_MX`). Con fuente: cargas del 35 %, ISR del 30 %, comisión a domicilio de hasta 30 % y rangos de
  inversión y arranque. Supuestos: sueldos, renta exacta, 84 meses de vida, 3 % de no cobradas, 3 % de descuentos, 10 % a domicilio y temporada.
- **Menú real** (`RECETAS`, `CARTA_ES`): las 17 bebidas de `app/cafe/cafe-data.js` del repo de StarSeed Café (06-07-2026), iguales a las que
  sirve la web. Del programa salen los ingredientes, las dosis y el precio en euros del tamaño mediano (350 ml). `CARTA_MX` es esa carta al cambio.
  Los precios que un local haya cambiado desde su panel no se han podido leer.
- **Supuestos que faltan por sustituir:** cuánto se vende de cada bebida (partes iguales; las 3 de temporada suman una), 3 g de hierba por infusión,
  300 g de base fermentada o jugo (el programa anota 16 g, que solo sirven para existencias), tiempo de barra, vaso, ventas y gastos del Café, y el precio de
  compra marcado «supuesto» (kombucha, kéfir, jugo, ginger beer, tepache, sidra, kvass, rooibos, sencha, pasiflora, melisa, terpenos y vainilla).
  Los demás precios son de menudeo o guía pública, no de las compras del Café.

## Resultados que fijan las pruebas

- Todos los factores, gastos de México y 3.000 bebidas al mes. **El precio medio manda:** el menú del programa es de locales de España y al cambio
  sale a 125 MXN de media, por encima de la carta de especialidad publicada en México (50 a 95 MXN). Hacen falta 86 MXN de media para apartar el 12 %.

| Precio medio con IVA | Queda al mes | De lo vendido sin IVA | Equilibrio (bebidas al mes) |
|---|---|---|---|
| 70 MXN | 11 MXN | 0 % | 3.000 |
| 80 MXN | 16.216 MXN | 8,1 % | 2.410 |
| 86 MXN | 25.939 MXN | 12 % | 2.155 |
| 95 MXN | 40.523 MXN | 17 % | 1.860 |
| 125 MXN (menú al cambio) | 89.462 MXN | 28,5 % | 1.275 |

- Dar Granos cuesta 0,7 puntos: sin ellos quedaría el 29,2 % con el menú al cambio.
- Local nuevo a 86 MXN de media: 649.677 MXN, primer mes sin pérdida el 5 y recuperado en el 26. Con el menú al cambio: 600.000 MXN y mes 11.
- España, con los euros del menú (5,85 € de media) y solo 6.225 € de gastos fijos: 40,1 % y equilibrio en 1.481. Es optimista: no incluye los demás factores.
- Reserva con los precios reales de 2016 a 2026 (café, cacao, azúcar): nunca por debajo de lo prometido.
- 2.000 futuros de 60 meses con uso del 15 % mensual: sin colchón falta alguna vez en el 85 % (café) y 88,6 % (cacao);
  con colchón e ingrediente guardado, 0 %. Con uso lento (3 %), cacao 4,65 %: la cobertura baja el valor para todos.
- Tarifas de `src/lib/servidores-starseed/tarifas.ts` por debajo de la calculada: almacén (0,9; hacen falta 1,6), disco (12; 15),
  GPU de 24 GB (90; 218), GPU de 80 GB (300; 706) y procesador si es dedicado (1,5; 13). La salida de datos está muy por encima (2; 0,27).

## Una bebida, una hora (`habitual.ts`)

Regla de Maggasukha (24-12): una bebida promedio, pasada de Granos a Semillas, da alrededor de 1 hora de servidor.
Servidor de esa hora (`SERVIDOR_HORA`): 2 procesadores compartidos y 4 GB. Tarifa propuesta (`TARIFAS`): 5,42 Semillas la hora.
Maggasukha aprobó esta base el 24-12 como promedios para las pruebas, ajustables después; no autoriza cobros reales ni migraciones.

| Con el menú del Café | 1 bebida | 1 al día, un mes | 2 al día, un mes |
|---|---|---|---|
| Semillas | 5,4 | 161 | 321 |
| Horas de servidor | 0,99 | 29,6 (1 al día) | 59,3 (2 al día) |
| O almacén durante un mes | 3,3 GB | 100 GB | 201 GB |
| O servidor dedicado (2 procesadores y 8 GB) | 6,1 min | 3,1 h | 6,1 h |
| O GPU de 24 GB | 1,5 min | 44 min | 1,5 h |

- Al pasar al menú real se bajó el respaldo del 7 % al 6 %; las tarifas no cambiaron.
- El 57 % de esas Semillas sale de ingredientes con precio supuesto. Si las bases fermentadas costaran 30 MXN el litro en vez de unos 80, la bebida
  promedio daría 0,73 h y habría que reajustar el respaldo.
- **Regla:** si la ventaja no supera el colchón, el dinero apartado paga la tarifa entera, con mantenimiento y ampliación.
- La hora es la media de la mezcla: de 19 minutos (Calma Profunda) a casi 2 horas (Frescor Cítrico). Tope mensual propuesto: 500 Semillas.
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
  [cacao](https://eledenmx.com/productos/superfoods/cacao-en-polvo-100-natural), [matcha, maca, hongos, extractos, proteína, colágeno y especias](https://www.granelvital.mx/collections/all),
  [almendra](https://www.costco.com.mx/Grocery/Grocery/Leches-y-Bebidas/Silk-Bebida-de-Almendra-sin-Azucar-6-pzas-de-946-ml/p/627001), [coco](https://www.rappi.com.mx/p/silk-bebida-vegetal-sabor-coco-sin-azucar-946ml-976323623),
  [manzanilla](https://www.mercadolibre.com.mx/manzanilla-picada-te-herbolaria-1kg/p/MLM2038797327), [cordyceps](https://www.mercadolibre.com.mx/250g-cu-melena-de-leon-cordyceps-en-polvo-organico/up/MLMU2959891008) (estos dos, vistos solo en el resultado de búsqueda).
- Local: [carta en México](https://cafeteriamos.com/blog/cuanto-cuesta-un-cafe-en-mexico), [gastos fijos](https://www.polotab.com/blog/serie-lanza-tu-cafeteria-2-el-plan-financiero-de-la-inversion-al-punto-de-equilibrio),
  [España](https://cafedeespecialidad.com.es/articulo/margen-beneficio-cafeteria), [comisiones](https://terminalfintech.com/cuanto-cuesta-aceptar-tarjetas-en-mexico-comisiones-de-todas-las-terminales/).
- Servidores: [Hetzner](https://docs.hetzner.com/general/infrastructure-and-availability/price-adjustment/), [RunPod](https://www.runpod.io/pricing), [luz](https://www.globalpetrolprices.com/Mexico/electricity_prices/).
- Factores: [salario mínimo 2027](https://blog.alegra.com/mexico/salario-minimo-2027/), [costo patronal](https://praxiumconsultores.com/blog/costo-de-un-empleado-con-salario-minimo-2026-para-el-patron),
  [inversión](https://www.americanindustrialmagazine.com/blogs/negocios/cuanto-cuesta-abrir-una-cafeteria-en-mexico-2026-desglose), [arranque](https://www.americanindustrialmagazine.com/blogs/negocios/punto-de-equilibrio-de-una-cafeteria-cuantos-cafes-vender-al-dia),
  [ISR](https://siemprealdia.co/mexico/fiscal/calculo-isr-en-resico-para-personas-morales/), [domicilio](https://www.uber.com/es-MX/newsroom/uber-eats-comisiones-para-pymes-mexico).
