# Nodo de encuentro de StarSeed

Servicio propio que une las señales de las llamadas y las estaciones, y da acceso al TURN del nodo
(relé de medios cuando la conexión directa no pasa). Corre como servicio de **usuario**: no hace falta
administrador. Node 20 o superior; una sola dependencia (`ws`), que se instala dentro de esta carpeta.

Contrato completo: `architecture/nodo-encuentro-1222.md`.

## Instalar

```
bash servicios/nodo-encuentro/systemd/instalar.sh --encender
```

- Crea `~/.starseed/nodo-encuentro.env` con permisos 600. Genera `NODO_TOKEN` y `NODO_TURN_SECRETO`
  aleatorios. No los imprime. Si ya existen, no los cambia.
- Copia la unidad a `~/.config/systemd/user/starseed-nodo-encuentro.service` y la enciende.
- Sin `--encender` solo copia la unidad. Ejecutarlo otra vez no cambia nada de lo ya hecho.

Para elegir la dirección de escucha, edita `~/.starseed/nodo-encuentro.env`:

- `NODO_HOST=127.0.0.1` (por defecto): solo esta máquina.
- `NODO_HOST=0.0.0.0`: atiende a la red local. Cualquier aparato de la red puede llegar a él.
- `NODO_MODO=privado` (por defecto): pide el token. `publico`: no pide token y el tope de pase es 2 h.

Después de cambiarlo: `systemctl --user restart starseed-nodo-encuentro.service`.

## Comprobar

```
curl -s http://127.0.0.1:8788/salud
```

Debe devolver `{"ok":true,...}`. Con `"turn":true` el nodo tiene TURN. Sin TURN, `"turn":false`.
Ver el estado y el registro: `systemctl --user status starseed-nodo-encuentro.service` y
`journalctl --user -u starseed-nodo-encuentro.service -n 30`.

Para saber si se puede entrar a este nodo desde otras redes: `node servicios/nodo-encuentro/alcance.mjs`. Solo mira, no abre
nada. Qué significa cada respuesta: `architecture/puentes-entre-neuronas-0101.md` §3.

## TURN (relé de medios)

Hace falta `turnserver` (paquete coturn). Si no está, `instalar.sh --turn` lo dice y sigue sin TURN.

1. Instala coturn sin administrador. Debian o Ubuntu:

   ```
   mkdir -p ~/starseed-coturn-deb && cd ~/starseed-coturn-deb
   apt-get download coturn
   dpkg -x coturn_*.deb ~/.starseed/coturn
   ldd ~/.starseed/coturn/usr/bin/turnserver | grep "not found"
   ```

   La última orden lista las bibliotecas que faltan. Si salen, descarga esos paquetes con
   `apt-get download <paquete>` y repite el `dpkg -x` de cada uno sobre `~/.starseed/coturn`.

2. Instala el TURN y ponle su dirección pública o de la red:

   ```
   bash servicios/nodo-encuentro/systemd/instalar.sh --turn --encender
   ```

3. En `~/.starseed/nodo-encuentro.env` pon `NODO_TURN_URLS=turn:<host-del-nodo>:3478` y reinicia el
   nodo. Si esa línea falta, el nodo no anuncia TURN aunque coturn esté encendido.

El TURN escucha en el puerto 3478 y reparte relés en los puertos 49160-49200. Las credenciales son de una hora como
mucho, generadas por el nodo a partir de `NODO_TURN_SECRETO`. El secreto queda en
`~/.starseed/nodo-turn.conf` (permisos 600).

## Quitar

```
systemctl --user disable --now starseed-nodo-encuentro.service starseed-nodo-turn.service
rm ~/.config/systemd/user/starseed-nodo-encuentro.service ~/.config/systemd/user/starseed-nodo-turn.service
rm -f ~/.starseed/nodo-turn.conf
systemctl --user daemon-reload
```

Quitar no borra `~/.starseed/nodo-encuentro.env`. Ahí están los secretos: bórralo solo si ya no lo
necesitas.
