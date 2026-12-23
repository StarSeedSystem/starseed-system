# VPN y malla (VPN1223)

Pedido de Maggasukha (23-12): opciones de VPN configurables sin perder nada de la malla. Diseño completo:
https://claude.ai/artifact/FyjFj8qWPE6GM1nBakMZYz

## Reglas

1. La malla (Bluetooth, red local, Wi-Fi directo, WebRTC) nunca depende de una VPN ni pasa por ella sin que la persona lo pida.
2. Nada en pantalla dice que hay VPN, Tor o cifrado si no hay un programa que lo haga.
3. «No se sabe» se dice; no se convierte en «no hay VPN».

## VPN1223A · Interruptores honestos y aviso de VPN activa

- **Quitado** del editor del tablero (Sistema): los interruptores de VPN, Tor y ZKP, los tres «servidores» y «Sincronizar y
  fusionar». Nadie leía su valor y el botón era una animación. En su sitio, «Red y VPN»: estado real y enlaces a lo que funciona.
- **Seguridad y Navegador** guardan preferencias que hoy no aplica ningún programa. Los textos lo dicen así.
- **Detección:** `vpnActiva()` en `native/servidor-local/puerta.cjs`, por `POST /__starseed/puerta/vpn` →
  `{ salida: true|false|null, privada: boolean }`. Mira por qué interfaz se llega a una dirección de fuera, no la ruta por
  defecto: WireGuard y OpenVPN la dejan como estaba. Android lo apunta en `red.json` (`vpn`).
- **Aviso:** `src/components/connectivity/aviso-vpn.tsx`, en el Hub de Conexiones, la red de dispositivos, Seguridad,
  el navegador y el tablero.
- **«En tu red»** (`sameNetworkDevices`) ya no se deduce por IP pública si uno de los dos aparatos sale por una VPN.
- La detección necesita una versión nueva de la app; con la anterior o en la web se dice que no se puede saber.

**Límites:** un túnel IPsec de Linux sin interfaz propia se ve como «no hay»; `ppp` (puede ser un módem) queda en «no se sabe».
Probado en Linux con túneles de verdad; en macOS, Windows y Android solo con las salidas de sus programas.
