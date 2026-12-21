# Matriz de pruebas de la malla (LAB1220G · 1221)

Qué es: un generador PURO que, desde la topología REAL (neuronas propias, enlaces vivos por carril, tabla de relevos,
puertas a internet), arma la lista de pruebas «universales» par × carril vivo × relevo posible × carga (mensaje,
archivo de 1 MB, llamada corta, internet si hay puerta), y un ejecutor que las lanza una a una.

- Código: `src/lib/banco-llamadas/generador-matriz.ts` (matriz, prioridad, topes, prueba manual),
  `tandas-pruebas.ts` (ejecutor, historial por versión, comparación, calidad por enlace, resumen de fallos, ventana de
  madrugada), `topologia-pruebas.ts`, `calidad-enlaces-pruebas.ts` (almacén que puede leer el radar),
  `pruebas-malla-real.ts` (lo real de cada aparato). Interfaz: MetaGenesis › Red y nodos › Capas y pruebas › Pruebas.
  Mac: `python3 scripts/puente/pruebas_malla.py matriz generar|lanzar|fallos` (lanza como órdenes del banco).
- Prioridad: primero lo que falló, luego lo nunca probado, «sin medir», y lo que fue bien (lo más antiguo antes).
  Topes por tanda: 24 órdenes y 16 MiB (12 en la Mac). Frecuencia: lo bien no se repite en 24 h, un fallo en 30 min.
- Solo neuronas de la MISMA cuenta. Otras cuentas o nodos públicos no entran: en el código no hay ningún registro de
  consentimiento del dueño, así que no se generan y se avisa.
- Aún no soportado por la orden universal (se marca y no se lanza): internet (va como `prueba-internet` del banco desde
  la Mac), llamada con carril fijo o con relevo, más de un relevo, relevo con carril fijo.
- Historial: `localStorage` de cada neurona (600 registros). Versión: `OS_VERSION` (+ versión nativa en la app).
- Resumen de fallos para MetaGenesis: solo fallos, ids de 8 hex, sin nombres ni huellas; POST a la ruta local
  `/api/banco-llamadas` (`tipo: "resumen-fallos"`) → `fallos-matriz.json` en la carpeta del banco (solo en la Mac).
- Tarea de madrugada (2–5 h local): apagada por defecto; solo corre si se sabe que no hay ronda abierta del banco, y eso
  solo se sabe en la Mac.
