# Nodos StarSeed: servicios que se pagan con Semillas (NOD1224)

Pedido por Maggasukha el 23-12-2026: usar el A1 de Oracle como primer nodo StarSeed **de prueba**, con las opciones ideadas en
`servidores-starseed-semillas-1223.md` funcionando de verdad dentro de sus límites, y dejar el sistema listo para otros nodos.
Las compras de Semillas se procesan como pagadas, pero son simuladas: no hay cobros reales.

## 1. Quién puede usarlo

- `semillas_ajustes.encendidas = false`: nadie gasta ni compra. La excepción son las cuentas de `semillas_pruebas`.
- Sus Semillas, compras y gastos llevan `simulada = true` y nunca se suman con dinero real.
- Un nodo con `prueba = true` solo lo ven esas cuentas. Las demás siguen viendo «todavía no disponible».
- Cada persona **autoriza** cada nodo con un máximo de Semillas al día (`starseed_permisos`). Sin permiso el nodo no gasta nada suyo.

## 2. Cartera

Migraciones `20261224100000_semillas_cartera.sql` y `20261224200000_nodos_starseed.sql`, aplicadas en producción el 24-12-2026
con el sí de Maggasukha. Reversas en `supabase/reversas/`, pruebas en `supabase/pruebas/`.

- **Precios con fecha** (`semillas_precio`, `semillas_tarifa`): planes de 100, 1000, 5000 y 10 000 Semillas al mes, Semilla
  suelta, tarifa de servicios y valor de cada Grano. Cambiar uno es añadir una fila; la pantalla nunca lleva precios fijos.
- La economía (divisas, coste real, valor por ingrediente) la calcula `economia-granos-semillas-1224.md`; aquí solo se aplica.
- **Reservar antes, medir después:** el nodo aparta una bolsa (1 h si está encendido, 24 h si solo ocupa disco), cobra lo medido
  y devuelve el resto. Los topes por servicio, por día y por mes los comprueba la base en cada reserva.
- Comprar y cambiar Granos llevan una clave por intento: repetir la misma petición no cobra dos veces.

## 3. El nodo (`servicios/nodo-starseed`)

| Pieza | Qué hace | Permisos |
|---|---|---|
| `src/` (servicio) | API, cuentas, archivos, medidor, IA | usuario sin privilegios |
| `ejecutor/` | único que habla con Docker, por un socket local | root, órdenes de una lista cerrada |

- **Identidad:** la persona entra con su sesión de StarSeed, que el nodo comprueba; el nodo entra en la cartera con su propia llave
  (en la base solo está su huella) y solo por las funciones `nodo_*`. La clave de servicio de Supabase nunca está en un nodo.
- **Recursos:** `almacen`, `neurona` (Linux con consola, Python, Node y Git), `contenedor` (web o programa) y `nodo` (citas para
  llamadas o relevo de estaciones). Además, IA del propio nodo.
- **Aislamiento:** sin privilegios, sistema de solo lectura salvo `/datos`, topes de procesador, memoria, procesos y disco (cuota
  XFS), red sin acceso al nodo, a otras cuentas, a la red interna ni a los metadatos de la nube.
- **Webs:** cada una en su propio subdominio `<enlace>.<dominio>`, nunca en el origen de la API.
- **Sin Semillas o al llegar al tope:** se apaga y se conserva. No se acumula deuda y siempre se puede leer, descargar y borrar.

Añadir otro nodo: `scripts/puente/nodo_starseed.py desplegar` y `alta` (lo registra con su país, dirección y oferta). La
pantalla lo muestra sola; no hay nada del A1 escrito en el código del OS.

## 4. En StarSeed OS

- `src/lib/servidores-starseed/cuenta.ts` (cartera y nodos) y `nodo.ts` (API del nodo). Se leen al abrir una pantalla que los use.
- `/servidores-starseed`: «Mi servidor», «Cartera» y «Límites y avisos» reales para quien tiene acceso.
- «Dónde ejecutar…»: los `.py`, `.js` y `.sh` del escritorio y de la Biblioteca corren en una neurona virtual y el resultado se
  ve en la ventana. Lo demás explica por qué no.
- Almacenamiento: medio `nodo-starseed` con lectura y escritura reales. IA: proveedor «Nodo StarSeed (Semillas)»; como gasta,
  **nunca se elige solo**.
- Un nodo virtual de citas se añade a los nodos de encuentro con «Usar en mis llamadas».

## 5. Límites de hoy

- El A1 ofrece 1 procesador, 1536 MB de memoria y 5 GB de disco: comparte máquina con el resto de servicios de StarSeed.
- Sin GPU. La IA responde despacio (123 s para 26 tokens con la máquina ocupada). No transmite ventanas de programas.
- **Los archivos no van cifrados con una llave de la persona:** quien administra el nodo podría leerlos. Se dice en pantalla.
- Lo suspendido por falta de Semillas no se borra nunca solo; el plazo de 30 días con avisos está sin construir.
- La VPN del A1 la lleva `servicios/salida-vpn`; todavía no descuenta Semillas.

## 6. Antes de abrirlo a más cuentas

1. Aislamiento reforzado de los contenedores (gVisor o máquinas virtuales): hoy comparten el núcleo del servidor.
2. Cifrado de los archivos con llave de la persona.
3. Nodos propios para esto, separados de la dirección y de la puerta de datos.
4. Pagos reales, revisión legal y publicación de las cuentas (`servidores-starseed-semillas-1223.md`).
