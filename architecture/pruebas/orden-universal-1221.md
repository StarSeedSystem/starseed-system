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
dueño (controladores) → firma → orden válida y no caducada → no repetida (id; memoria acotada que, llena, rechaza
`memoria-llena` en vez de olvidar) → frecuencia por clave (6/min, 60/h). Otra cuenta o firma rota: ni se ejecuta ni
se contesta. Auténtica pero no ejecutable: se contesta `rechazada` con el motivo a la neurona dueña de la clave.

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

`orden-universal-real.ts` lo une a lo real (transporte-universal, clave del aparato, permiso de control) pero **no se
arranca todavía**: falta exportar `mundoMallaReal()` de `app.ts` y llamar a `iniciarCanalOrdenUniversal(mundo)` junto a
`iniciarCanalControl()`. Pendiente también: la vuelta exige que el que lanza tenga aceptada la clave del ejecutor.

## Simulador = aparatos

`src/lib/malla/__tests__/banco-simulacion-orden-universal.test.ts`: la misma orden viaja firmada por un cable simulado
(tableta → Mac), se ejecuta en un `MundoMalla` hecho con el arnés SIM1220 y el motor de archivos real (huella SHA-256 a
cada lado, duplicados contados en el destino), y el veredicto coincide con `evaluarCriterios` y con ejecutarla
directamente en el mundo. Números de simulación, marcados «simulado» en la vía.
