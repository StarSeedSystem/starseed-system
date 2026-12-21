# Orden de prueba universal (LAB1220F · 21-12-2026)

Desarrolla la §4 y la §3.8 de `laboratorio-pruebas-malla-1220.md`. Una prueba es un JSON firmado por la cuenta que
viaja por la malla y se ejecuta con el MISMO código en el simulador y en los aparatos.

## Formato

```json
{
  "v": 1, "id": "LAB-0001", "firma": "cuenta", "caduca": "2026-12-21T02:00:00Z",
  "origen": "<uuid de la neurona que ejecuta>", "destino": "<uuid | huella hex 64 | https://… solo internet>",
  "ruta": { "via": "auto", "relevos": [], "vetar": [], "capa": "privada" },
  "carga": { "tipo": "archivo", "bytes": 1048576, "fragmentos": "auto", "cifrado": "obligatorio" },
  "criterios": { "acuse": true, "huellaIgual": true, "latenciaMaxMs": 800, "kbpsMin": 100, "sinDuplicados": true },
  "condiciones": ["sin-internet-en:origen"]
}
```

Validador estricto `leerOrdenUniversal` (`src/lib/banco-llamadas/orden-universal.ts`, puro): un campo desconocido se
rechaza; `caduca` es obligatoria y como mucho 2 h por delante; `bytes` 1…100 MiB (solo archivo, vídeo, internet);
`duracionS` 1…900 (llamada, vídeo, internet); hasta 4 relevos; `vetar` ⊂ {directo, lan-tcp, ble-gatt, ble-l2cap,
wifi-direct, wifi-aware}; `cifrado` solo «obligatorio»; `huellaIgual` solo en archivo; capa «cuenta» solo con vía
auto o cuenta. Cada rechazo dice su motivo (`caducada`, `tope:bytes`, `campo-desconocido:x`…).

**Condiciones = pasos a mano**, lista cerrada: `sin-internet-en|sin-wifi-en|sin-bluetooth-en|pantalla-encendida-en|
app-abierta-en` × `origen|destino|relevo`, más `router-apagado` y `aparatos-separados`. Una desconocida se rechaza.
Con condiciones, el ejecutor no hace nada hasta que la persona de ese aparato dice que están hechas (`paso-a-mano`).

## Firma y verificación (`orden-universal-firma.ts`)

Reutiliza el control entre neuronas (ORD1114P): sobre `{v, carga, firma}` con `aud starseed.control-neuronas.v1`,
clave ECDSA P-256 del aparato (`firmarOrdenControl`) y la acción reservada `orden-universal` (vuelta:
`orden-universal.resultado`). El que recibe comprueba: forma → acción → misma cuenta → para mí → clave aceptada por el
dueño (controladores) **y vigente** → firma → orden válida y no caducada → no repetida → frecuencia por clave (6/min,
60/h). Otra cuenta o firma rota: ni se ejecuta ni se contesta. Auténtica pero no ejecutable: se contesta `rechazada`
con el motivo a la neurona dueña de la clave, **con tope** (6 respuestas «rechazada» por clave y minuto; pasado el
tope solo se anota: un sobre repetido mil veces no convierte al aparato en altavoz).

**Clave vigente (LAB1221).** Las claves salen de `clavesVigentes` (`orden-universal-real.ts`) con la MISMA regla que la
puerta de control (`vigenciaControlador` de `control-remoto/sesion.ts`): fuera las de límite cumplido (el elegido al
aceptar), las restringidas a otro aparato (sin saber cuál es este, tampoco valen) y aquellas a las que la persona de
este aparato les terminó la sesión (`PuertaControl.terminadoPorElDueno`). Permiso apagado: ninguna.

**No repetida (LAB1221).** `seq` estrictamente creciente por clave emisora (el contador monótono de
`firmarOrdenControl`) y anti-repetición por id con su caducidad (memoria acotada que, llena, rechaza `memoria-llena` en
vez de olvidar). Ambas cosas se guardan en un almacén inyectable (`almacenLocalAntiRepeticion`: almacenamiento local,
clave `starseed.orden-universal.anti-repeticion.v1`, tope 1024, lo caducado se limpia al cargar), así que un sobre
capturado no vuelve a valer tras recargar la app. Consecuencia conocida: dos órdenes de la misma clave que lleguen
cambiadas de orden por carriles distintos, la segunda se rechaza `repetida` (se relanza).

**Resultado firmado (LAB1221).** `verificarResultadoUniversal` valida lo medido campo a campo (`ok` booleano, `motivo`
texto, `durS` y demás números finitos, textos y sí/no con su tipo): un tipo equivocado es `forma`. Quien lanza limpia
su temporizador al llegar el resultado, y un `enviar` que lanza (también en síncrono) da `sin-enlace` sin dejar nada
esperando.

## Traducción y veredicto (`orden-universal.ts`)

`aOrdenMalla` → `prueba-mensaje|archivo|llamada` del banco (BAN1130M) para `ejecutarOrdenMalla` tal cual. **No
soportado aún** (motivo, sin fingir): carga vídeo/control/internet, capa pública, fragmentos fijos, varios relevos
(`multisalto`, hasta LAB1220C), vetar un carril concreto (`vetar-carril`), relevo con carril fijo
(`relevo-con-carril-fijo`) y relevo en la capa de la cuenta (`relevo-en-capa-cuenta`). Un relevo (uuid u 8 hex) y/o
`vetar: ["directo"]` sí se traducen (LAB1220A): orden del banco con `via: "rele"`, `relevo` y `vetar`; un relevo por
nombre suelto es `no-traducible`.

`evaluarCriterios`: el fallo de la ejecución manda; luego el primer criterio que falla (`criterio:<nombre>`); luego el
primero sin medir (`sin-medir:<nombre>`), que nunca es verde. Acuse de un archivo = huella devuelta por el destino.
Quien lanzó vuelve a evaluar con lo medido (no se fía solo del veredicto del otro).

## Por la malla (`orden-universal-malla.ts`)

Canal `orden-universal`; tramas `{t:"ou.orden", sobre}` y `{t:"ou.resultado", sobre}`. `crearNodoOrdenes(deps)` con
todo inyectado (enviar, firmar, claves, mundo). Una orden a la vez (`ocupado`). Firmado, no cifrado: solo lleva la
prueba y sus métricas.

`orden-universal-real.ts` lo une a lo real (transporte-universal, clave del aparato, claves vigentes del permiso de
control, almacén local de la anti-repetición) y **ya arranca**: `banda-control.tsx` llama a
`arrancarOrdenUniversalReal()` (con `import()` perezoso, junto a `iniciarCanalControl()`), que toma el mundo real del
banco (`mundoMallaReal()` de `app.ts`) y nunca rompe la app si falta algo. Pendiente: la vuelta exige que el que lanza
tenga aceptada la clave del ejecutor.

## Órdenes de la malla que usa (LAB1221)

- `prueba-internet` es estricta: un campo desconocido rechaza la orden, y `vetar` también (el túnel no sabe vetar el
  directo; no se finge).
- El carril de internet se informa a su granularidad MEDIDA (`viaMedidaDeCarril`: `lan-tcp`, `bluetooth`, `wifiP2p` o
  `sin-medir`, nunca el modo pedido) y se compara por familia: otra familia es `carril-distinto`; sin medir, con carril
  fijo, `carril-sin-medir`.
- La sesión de prueba de internet tiene un token propio que viaja en SU petición (`prueba: <token>` hasta
  `native/servidor-local/puerta.cjs`, y en la tubería pendiente hasta `puente-local`): el tráfico real al mismo host no
  la pisa y dos ejecuciones no se mezclan.
- Un relevo de 8 hex también se comprueba que sea de la cuenta (`esDeMiCuenta`, que resuelve prefijos sin ambigüedad).
- Por el motor de relevo, si no pasó por ningún relevo (sin relevo ni veto, la ruta fue directa), la vía se etiqueta
  `directo`, nunca `rele` (`carrilDeRelevoForzado`).

## Simulador = aparatos

`src/lib/malla/__tests__/banco-simulacion-orden-universal.test.ts`: la misma orden viaja firmada por un cable simulado
(tableta → Mac), se ejecuta en un `MundoMalla` hecho con el arnés SIM1220 y el motor de archivos real (huella SHA-256 a
cada lado, duplicados contados en el destino), y el veredicto coincide con `evaluarCriterios` y con ejecutarla
directamente en el mundo. Números de simulación, marcados «simulado» en la vía.

## Modo testigo · `criterios.fragmentosVerificados` (LAB1220E, 21-12)

`"criterios": { "fragmentosVerificados": true }` pide a la orden del banco `testigo: true`. El mundo enciende los testigos
(`src/lib/malla/testigo-trozos.ts`) SOLO para esa orden, después de comprobar caducidad, cuenta y carril: caducan (como
mucho 30 min), tienen memoria acotada (4096 trozos) y se borran solos. Cada relevo (`relevo/motor.ts`, gancho `testigo`),
cada carril del reparto de vídeo (`repartirTrozosVideo` en `elector-caminos.ts`), la puerta y el relé del túnel
(`puerta/tunel.ts`, gancho `testigo`) y el destino anotan solo tamaño, huella SHA-256 de lo sellado, id de transferencia
e índice. `comprobarTestigos` devuelve el bloque `testigo` de `ResultadoMalla`:

- `relevoSinClave`: el testigo del relevo intenta abrir el sobre (mensaje) o la oferta sellada (archivo, que es lo único
  que lleva la clave de los trozos) con la privada del propio relevo. Si abre → `false` y fallo. Sin nada que intentar
  → «sin medir». En el túnel el cifrado es el TLS de punta a punta: se comprueba que los bytes tienen forma de
  registros TLS, pero `relevoSinClave` queda «sin medir».
- misma huella por trozo en medio y en el destino; perdidos (lo visto en medio que no llega, huecos de índice; en el
  túnel, bytes que no cuadran entre tramos); duplicados que vio el destino (descartados bien = no es error);
  `claro` = trozos sin la forma sellada (en lo privado, fallo).

Línea final: `testigo=ok|fallo|sin-medir trozos=… dup=… perdidos=… claro=… relevo-sin-clave=si|no|sin-medir`. Sin
datos de testigo el criterio es «sin medir», nunca verde. **Pendiente para aparato real:** que el informe del testigo de
otra neurona (el relevo) vuelva por la malla al origen; hoy `app.ts` no implementa `armarTestigo`/`informeTestigo` y el
bloque sale «sin-medir» en los aparatos.
