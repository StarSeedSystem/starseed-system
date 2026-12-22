"""Proceso de Reticulum oficial para la prueba manual DSM1222G. Lo arranca `prueba-oficial.mjs`.

Uso: extremo-oficial.py nodo|recibe|envia CARPETA [DESTINO DATO]
Solo llama a la interfaz pública de Reticulum. Cada dato que necesita la prueba sale como «@@MARCA valor».
"""
import sys
import time

import RNS

modo, carpeta, *resto = sys.argv[1:]


def di(marca, valor):
    print(f"\n@@{marca} {valor}", flush=True)


red = RNS.Reticulum(carpeta)
di("VERSION", RNS.__version__)
UNO, NOMBRE = RNS.Destination.SINGLE, ("starseed", "malla")

if modo == "recibe":
    propio = RNS.Destination(RNS.Identity(), RNS.Destination.IN, UNO, *NOMBRE)
    propio.set_packet_callback(lambda datos, paquete: di("RECIBIDO", datos.hex()))
    di("DESTINO", propio.hash.hex())

if modo == "envia":
    destino, dato = map(bytes.fromhex, resto)
    while not (RNS.Transport.has_path(destino) and RNS.Identity.recall(destino)):
        RNS.Transport.request_path(destino)
        time.sleep(2)
    di("SALTOS", RNS.Transport.hops_to(destino))
    lejano = RNS.Destination(RNS.Identity.recall(destino), RNS.Destination.OUT, UNO, *NOMBRE)
    RNS.Packet(lejano, dato).send()

# La prueba cierra el proceso. Quien recibe se anuncia cada 5 s, por si el otro extremo llegó tarde.
while True:
    if modo == "recibe":
        propio.announce()
    time.sleep(5)
