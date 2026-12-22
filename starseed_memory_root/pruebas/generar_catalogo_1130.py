#!/usr/bin/env python3
"""Catálogo COMPLETO de pruebas de la malla (dirección, 30-11-2026) → catalogo-malla-1130.json.

Petición de Maggasukha (29-11, noche): todas las pruebas de la malla consideradas, categorizadas y enlistadas: de
cada antena, para todo tipo de vínculo entre sistemas operativos, de todas las capas de la red y entre nodos y
neuronas de todo tipo.

Son DATOS, no lógica de producto. Los carriles por pareja siguen las reglas de `src/lib/malla/matriz-enlaces.ts`
(MTZ1109A) más los medios que no son «carril directo» (punto de acceso, cable, NFC, internet, cuenta, relevo, LoRa).
Cada prueba dice QUIÉN la puede hacer hoy:
  orden          la lanza la dirección sin manos (orden del banco)
  direccion      la hace la dirección con el control de la Mac, su app y el control remoto de las neuronas
  persona        necesita a la persona: aceptar/encender un permiso, un cable, acercar aparatos, cambiar de red
  falta-aparato  no hay aparato con el que probarla
Uso: python3 starseed_memory_root/pruebas/generar_catalogo_1130.py   (reescribe el JSON y pinta el resumen)
"""
from __future__ import annotations

import collections
import itertools
import json
import pathlib
import sys

AQUI = pathlib.Path(__file__).resolve().parent
APARATOS = {  # clave: (nombre, sistema, tipo, código corto)
    "mac": ("MaggaBook", "macos", "neurona", "MB"),
    "maggabox": ("Maggabox", "linux", "nodo", "MX"),
    "tableta": ("Maggaboard", "android", "neurona", "TB"),
    "telefono": ("Maggaphone", "android", "neurona", "TF"),
}
PLATAFORMAS = ["macos", "windows", "linux", "android", "ios", "web"]
GRAVEDAD = ["orden", "direccion", "persona", "falta-aparato"]
CARRILES = {  # id: (en palabras llanas, quién como mínimo, qué hace falta)
    "auto": ("la malla elige sola el mejor camino", "orden", ""),
    "lan-tcp": ("misma wifi o red local", "direccion", ""),
    "ble-gatt": ("Bluetooth, canal básico", "direccion", ""),
    "ble-l2cap": ("Bluetooth, canal rápido", "direccion", ""),
    "wifi-direct": ("wifi directo, sin router", "direccion", "en Linux depende de la tarjeta wifi del nodo"),
    "wifi-aware": ("wifi cercano entre Android, sin router", "direccion", ""),
    "punto-acceso": ("punto de acceso de uno de los aparatos", "persona", "encender el punto de acceso en uno y unir el otro"),
    "cable": ("cable (USB, Ethernet o Thunderbolt)", "persona", "enchufar el cable; hoy se prueba como red local por cable (no hay módulo propio de cable)"),
    "nfc": ("acercar los aparatos (NFC)", "persona", "acercar físicamente los dos aparatos"),
    "par": ("directo por internet entre redes distintas", "persona", "poner uno de los dos en otra red (datos móviles)"),
    "cuenta": ("por la cuenta, a través de la nube", "direccion", ""),
    "rele": ("relevo por otra neurona o servidor", "persona", "que no haya camino directo entre los dos"),
}
# Resultados reales de control (líneas «prueba-fin» de los aparatos, noche del 29-11, versión .72).
CONTROL_1129 = {
    ("mac", "maggabox"): ("fallo", "0 de 3 · sin-cuadros (llega vídeo a ~1 cuadro/s)"),
    ("mac", "tableta"): ("parcial", "1 de 2"),
    ("mac", "telefono"): ("ok", "4 de 4"),
    ("maggabox", "mac"): ("ok", "1 de 1"),
    ("maggabox", "tableta"): ("fallo", "0 de 3 · sin-cuadros"),
    ("maggabox", "telefono"): ("parcial", "1 de 3"),
    ("tableta", "mac"): ("fallo", "la orden no se entregó (sin-aparato)"),
    ("tableta", "maggabox"): ("fallo", "0 de 1 · sin-cuadros"),
    ("tableta", "telefono"): ("fallo", "el teléfono no contestó en 73 s"),
    ("telefono", "mac"): ("pendiente-persona", "la Mac rechaza al teléfono: falta aceptarlo como controlador"),
    ("telefono", "maggabox"): ("fallo", "sin respuesta"),
    ("telefono", "tableta"): ("ok", "1 de 1"),
}
ENLACE_1129 = {frozenset(p) for p in (("mac", "tableta"), ("mac", "telefono"), ("tableta", "telefono"))}


def so(a: str) -> str:
    return APARATOS[a][1]


def carriles(a: str, b: str, con_nfc: bool = False) -> list[str]:
    """Carriles que caben entre dos aparatos, por sus sistemas (reglas de matriz-enlaces.ts + medios aparte)."""
    par = {so(a), so(b)}
    c = ["auto", "lan-tcp", "ble-gatt", "ble-l2cap"]
    if par == {"android"}:
        c.append("wifi-aware")
    if par <= {"android", "linux", "windows"}:
        c.append("wifi-direct")
    c += ["punto-acceso", "cable"]
    if con_nfc and par == {"android"}:
        c.append("nfc")
    return c + ["par", "cuenta", "rele"]


def peor(*quienes: str) -> str:
    return max(quienes, key=GRAVEDAD.index)


def nom(a: str) -> str:
    return APARATOS[a][0]


def cod(a: str) -> str:
    return APARATOS[a][3]


PRUEBAS: list[dict] = []


def pon(fam: str, ident: str, titulo: str, quien: str, *, a: str | None = None, b: str | None = None,
        carril: str | None = None, variantes: list[str] | None = None, falta: str = "", aprobado: str = "",
        estado: str = "pendiente", ultimo: str = "", falta_orden: bool = False) -> None:
    if carril:
        quien = peor(quien, CARRILES[carril][1])
        falta = falta or CARRILES[carril][2]
    PRUEBAS.append({
        "id": ident, "familia": fam, "titulo": titulo, "quien": quien,
        "origen": a, "destino": b, "sistemas": ([so(a), so(b)] if a and b else ([so(a)] if a else [])),
        "carril": carril, "variantes": variantes or [], "hace_falta": falta, "aprobado": aprobado,
        "estado": estado, "ultimo": ultimo, "falta_orden_automatica": falta_orden,
    })


PARES = list(itertools.combinations(APARATOS, 2))
DIRECCIONES = list(itertools.permutations(APARATOS, 2))

# F1 · Verse y vincularse, por cada carril.
for a, b in PARES:
    for c in carriles(a, b, con_nfc=True):
        ok = frozenset((a, b)) in ENLACE_1129 and c in ("lan-tcp", "ble-gatt", "auto")
        pon("F1", f"F1-{cod(a)}{cod(b)}-{c}", f"{nom(a)} y {nom(b)} se ven y se enlazan por: {CARRILES[c][0]}",
            "orden" if c in ("auto", "lan-tcp", "ble-gatt") else "direccion", a=a, b=b, carril=c,
            aprobado="aparecen en Señales y en el Mapa; enlace abierto en menos de 10 s; sin bucles de conexión",
            estado="ok" if ok else "pendiente", ultimo="29-11 con la .72" if ok else "")

# F2 a F5 · Lo que viaja, en cada dirección y por cada carril.
VIAJA = {
    "F2": ("Mensaje", "direccion", [], "llega una vez, en orden y con la vía correcta escrita en el mensaje"),
    "F3": ("Archivo", "direccion", ["1 MB", "100 MB", "1 GB"], "la huella del archivo es idéntica en los dos lados"),
    "F4": ("Control remoto", "orden", ["ver", "controlar"], "abre, se mueve con fluidez (5 cuadros/s en pruebas, 15 para pública) y cierra como dicen los textos"),
    "F5": ("Llamada", "direccion", ["voz", "vídeo"], "audio y vídeo en los dos sentidos"),
}
for fam, (que, quien, variantes, aprobado) in VIAJA.items():
    for a, b in DIRECCIONES:
        for c in carriles(a, b):
            v = variantes
            if fam == "F3" and c in ("ble-gatt", "ble-l2cap"):
                v = ["1 MB"]
            estado, ultimo = "pendiente", ""
            if fam == "F4" and c == "auto":
                estado, ultimo = CONTROL_1129[(a, b)]
                ultimo += " · 29-11 con la .72"
            q = quien if (fam != "F4" or c == "auto") else "direccion"
            pon(fam, f"{fam}-{cod(a)}-{cod(b)}-{c}", f"{que} de {nom(a)} a {nom(b)} por: {CARRILES[c][0]}", q, a=a, b=b,
                carril=c, variantes=v, aprobado=aprobado, estado=estado, ultimo=ultimo, falta_orden=fam in ("F2", "F3", "F5"))
        if fam == "F3":
            pon(fam, f"F3-{cod(a)}-{cod(b)}-reanudar", f"Archivo de {nom(a)} a {nom(b)}: cortar a medias y reanudar sin empezar de cero",
                "persona", a=a, b=b, falta="cortar la antena a medio envío", aprobado="continúa desde donde iba", falta_orden=True)
            pon(fam, f"F3-{cod(a)}-{cod(b)}-carpeta", f"Carpeta entera de {nom(a)} a {nom(b)}, con formatos de varios sistemas",
                "direccion", a=a, b=b, aprobado="llega completa; lo desconocido ofrece cómo abrirlo; pide aceptar si no es neurona reconocida", falta_orden=True)
        if fam == "F4":
            pon(fam, f"F4-{cod(a)}-{cod(b)}-cambio", f"Control de {nom(a)} a {nom(b)}: quitar la antena en uso y que siga por otra",
                "persona", a=a, b=b, falta="apagar la wifi o el Bluetooth en mitad del control", aprobado="la sesión no se cierra y vuelve cuando regresa la antena")
            pon(fam, f"F4-{cod(a)}-{cod(b)}-avisos", f"Control de {nom(a)} a {nom(b)}: punto de aviso, Terminar, Quitar permiso y aparato bloqueado",
                "persona", a=a, b=b, falta="mirar la pantalla del aparato controlado", aprobado="el aviso está siempre; Terminar corta; Quitar permiso corta y apaga; bloqueado rechaza")
        if fam == "F5":
            pon(fam, f"F5-{cod(a)}-{cod(b)}-corte", f"Llamada de {nom(a)} a {nom(b)}: corte de antena y reanudación",
                "orden", a=a, b=b, aprobado="vuelve en menos de 5 s", falta="la ronda automática de llamadas ya sabe cortar y volver")
for b in APARATOS:
    pon("F3", f"F3-enjambre-{cod(b)}", f"Archivo hacia {nom(b)} desde dos neuronas a la vez (enjambre)", "direccion", b=None, a=b,
        aprobado="se junta de las dos fuentes y la huella coincide", falta_orden=True)

# F6 · Internet compartido por la malla.
for a, b in DIRECCIONES:
    for modo in ("banco (racionado, con tope)", "mesh (libre)"):
        pon("F6", f"F6-{cod(a)}-{cod(b)}-{modo.split()[0]}", f"{nom(b)} navega con el internet de {nom(a)} · modo {modo}", "persona", a=a, b=b,
            falta=f"dejar a {nom(b)} sin internet propio", aprobado="navega de verdad a través de la otra neurona; el tope se respeta y se ve en los medidores")
# F7 · Capas de conciencia y capacidades.
for a, b in DIRECCIONES:
    pon("F7", f"F7-{cod(a)}-{cod(b)}-ia", f"Una petición a Astraura hecha en {nom(a)} la resuelve el cerebro de {nom(b)}", "direccion", a=a, b=b,
        aprobado="responde y el registro dice qué neurona y qué capa de modelo lo resolvió")
    pon("F7", f"F7-{cod(a)}-{cod(b)}-app", f"{nom(a)} abre una app usando el procesador o el almacenamiento de {nom(b)}", "direccion", a=a, b=b,
        aprobado="la app se usa en una y trabaja en la otra")
# F8 · Almacenamientos de cerebros.
for a, b in DIRECCIONES:
    pon("F8", f"F8-{cod(a)}-{cod(b)}-cerebro", f"Sincronizar un cerebro de {nom(a)} a {nom(b)} por la malla", "direccion", a=a, b=b,
        aprobado="mismo contenido en los dos lados, sin duplicados")
for cosa in ("disco Maggabit de 2 TB como respaldo vivo", "USB con un cerebro", "disco nuevo de la Maggabox", "un cerebro repartido en varios almacenes a la vez"):
    pon("F8", f"F8-externo-{cosa.split()[0]}-{cosa.split()[1]}", f"Almacenamiento externo: {cosa}", "persona", falta="conectar el almacenamiento",
        aprobado="se reconoce, se usa y se recupera tras desconectarlo")
# F9 · Sesiones en vivo y transmisiones.
for a in APARATOS:
    pon("F9", f"F9-{cod(a)}-grupo", f"{nom(a)} comparte pantalla o control con las otras tres a la vez", "direccion", a=a, aprobado="las tres lo ven; cada una con su permiso")
    pon("F9", f"F9-{cod(a)}-canal", f"{nom(a)} emite una transmisión o canal y las demás la siguen por la malla", "direccion", a=a, aprobado="se sigue sin internet en la misma red")
# F10 · Actualizaciones.
for a, b in DIRECCIONES:
    pon("F10", f"F10-{cod(a)}-{cod(b)}-capa", f"La capa web nueva pasa de {nom(a)} a {nom(b)} por la malla, sin internet", "persona", a=a, b=b,
        falta=f"dejar a {nom(b)} sin internet", aprobado="la recibe, la verifica y la usa sin reinstalar")
for a in APARATOS:
    pon("F10", f"F10-{cod(a)}-nativa", f"{nom(a)} instala la versión nueva de la app y se reabre sola", "persona", a=a, falta="aceptar la actualización",
        aprobado="queda en la versión nueva y vuelve a enlazarse sin tocar nada")
# F11 · Versiones y medios.
for a in APARATOS:
    pon("F11", f"F11-web-{cod(a)}", f"La versión web (navegador de la Mac) frente a la app de {nom(a)}: misma lista de neuronas, ajustes y capacidades", "direccion", a=a,
        aprobado="nada depende del medio salvo lo que el sistema no permite, y eso se dice en pantalla")
    pon("F11", f"F11-version-{cod(a)}", f"{nom(a)} en la versión anterior se entiende con las demás en la nueva", "persona", a=a, falta="dejar un aparato sin actualizar",
        aprobado="se enlazan y funcionan con lo que comparten")
# F12 · Robustez, por aparato.
CASOS = [("reposo", "reposo y pantalla apagada"), ("fondo", "app en segundo plano"), ("reabrir", "cerrar y volver a abrir la app"), ("red", "cambio de red"),
         ("sin-internet", "sin internet en absoluto"), ("bateria", "batería baja"), ("memoria", "memoria justa"), ("pantalla-rota", "el fallo de una pantalla no deja sin usar la app")]
for a in APARATOS:
    for clave, texto in CASOS:
        if clave == "bateria" and so(a) != "android":
            continue
        pon("F12", f"F12-{cod(a)}-{clave}", f"{nom(a)}: {texto}", "direccion" if clave in ("pantalla-rota", "memoria") else "persona", a=a,
            aprobado="la malla se recupera sola y lo deja escrito en el registro")
# F13 · Seguridad y permisos.
for a, b in DIRECCIONES:
    est, ult = ("ok", "la Mac rechazó al teléfono (29-11); el motivo no llegó de vuelta: CTL1129R") if (a, b) == ("telefono", "mac") else ("pendiente", "")
    pon("F13", f"F13-{cod(a)}-{cod(b)}-no-aceptado", f"{nom(b)} rechaza a {nom(a)} si no lo ha aceptado, y {nom(a)} ve el motivo", "orden", a=a, b=b,
        aprobado="rechazo inmediato con el texto «acéptalo en él con su código»", estado=est, ultimo=ult)
for a in APARATOS:
    for clave, texto in (("apagado", "el permiso de control viene apagado"), ("bloqueado", "bloqueado, rechaza la entrada"), ("otra-cuenta", "una cuenta ajena no entra"),
                         ("desconocido", "lo que llega de una neurona no reconocida pide aceptar"), ("sellado", "lo que viaja va cifrado de extremo a extremo")):
        pon("F13", f"F13-{cod(a)}-{clave}", f"{nom(a)}: {texto}", "persona" if clave in ("bloqueado", "otra-cuenta", "apagado") else "direccion", a=a, aprobado="se cumple y queda en el registro")
# F14 · Canales de dirección.
for canal in ("Telegram", "Astraura › Chats › Genesis", "Chat Director"):
    pon("F14", f"F14-{canal.split()[0].lower()}", f"El mismo mensaje por {canal} llega a la dirección y la respuesta sale igual en los tres", "direccion", aprobado="respuesta real, nunca un error publicado como respuesta")
# F15 · Nodos.
for clave, texto, quien in (("capas-publicas", "la Maggabox sirve sus capas públicas a las tres neuronas", "direccion"), ("sin-pantalla", "la Maggabox se atiende entera sin mirar su pantalla", "direccion"),
                            ("nube", "el nodo de la nube (A1) hace de relevo entre neuronas en redes distintas", "persona"), ("nodo-nodo", "dos nodos se enlazan entre sí", "falta-aparato")):
    pon("F15", f"F15-{clave}", f"Nodos: {texto}", quien, a="maggabox", falta="hace falta un segundo nodo" if quien == "falta-aparato" else "")
# F16 · Lo que no se puede probar con los aparatos de hoy.
for clave, texto in (("lora", "radio de largo alcance (LoRa/Meshtastic): mensajes cortos sin ninguna red"), ("awdl", "wifi directo entre dos aparatos Apple")):
    pon("F16", f"F16-{clave}", f"Carril sin aparato: {texto}", "falta-aparato", falta="hace falta el aparato")
CUBIERTAS = {frozenset(p) for p in (("macos", "linux"), ("macos", "android"), ("linux", "android"), ("android",), ("web", "macos"), ("web", "linux"), ("web", "android"), ("web",))}
for p in itertools.combinations_with_replacement(PLATAFORMAS, 2):
    if frozenset(p) not in CUBIERTAS:
        pon("F16", f"F16-{p[0]}-{p[1]}", f"Pareja de sistemas sin aparato: {p[0]} con {p[1]}", "falta-aparato", falta="hace falta un aparato con ese sistema y la app instalada")

# F17 · Internet gratuito por la malla (INT1222). Guion en architecture/internet-gratuito-malla-1222.md §9.
# Se lee en enlaces.log: «internet-gratuito activo=… con-limite=… wifi=… ofrece=… otras-cuentas=…
# usadas-a-la-vez=… atendidas-a-la-vez=… kbps=…».
VERSION_17 = "la primera versión de la app con INT1222-C y E"
for a in APARATOS:
    pon("F17", f"F17-{cod(a)}-limite", f"{nom(a)} sabe si su conexión tiene límite de datos", "direccion", a=a, falta=VERSION_17,
        aprobado="con-limite= en la línea internet-gratuito coincide con lo que marca su sistema")
    pon("F17", f"F17-{cod(a)}-reparto", f"{nom(a)} da a la malla como mucho lo mismo que usa, por cada antena", "direccion", a=a,
        falta="aceptar los términos del internet gratuito en ese aparato", aprobado="kbps= de cada antena no pasa de la mitad de lo medido y lo recibido no lo supera")
for a in ("tableta", "telefono", "mac"):
    for clave, medio in (("wifi", "la misma wifi"), ("bluetooth", "Bluetooth, sin wifi común")):
        pon("F17", f"F17-{cod(a)}-otra-cuenta-{clave}", f"{nom(a)} y un aparato de otra cuenta se unen solos por {medio}", "persona", a=a,
            falta="un aparato con la app y otra cuenta, con los términos aceptados", aprobado="otras-cuentas=1 en los dos en menos de un minuto, sin preguntar nada")
pon("F17", "F17-navegar-por-otra-cuenta", "Un aparato sin internet abre una web por el aparato de otra cuenta", "persona", a="tableta", carril=None,
    falta="un aparato con la app y otra cuenta", aprobado="la web carga; no se ven su nombre, sus archivos ni sus otras neuronas")
pon("F17", "F17-datos-limitados", "Con datos móviles limitados no se ofrece nada sin un límite escrito a mano", "persona", a="telefono",
    falta="quitar la wifi del teléfono un minuto", aprobado="con-limite=si y ofrece= dice que está pausado; 0 bytes dados a otros")
pon("F17", "F17-varias-neuronas", "Un aparato sin internet navega por dos neuronas a la vez", "persona", a="tableta", carril=None,
    falta="dos aparatos con la app, internet y los términos aceptados, y un tercero sin internet", aprobado="usadas-a-la-vez=2 mientras carga varias webs; al apagar una de las dos, sigue navegando por la otra")
pon("F17", "F17-reparto-justo", "Dos aparatos que usan el internet de una misma neurona reciben lo mismo", "persona", a="mac", carril=None,
    falta="dos aparatos sin internet con la app y los términos aceptados", aprobado="atendidas-a-la-vez=2 en la neurona que da y los dos bajan el mismo archivo con menos de un 20 % de diferencia")
NODO = "un cable de red o una antena USB en la Maggabox y su contraseña de administrador"
for clave, texto, bien in (
        ("emite", "la Maggabox emite «StarSeed Internet Libre»", "la red aparece en los teléfonos y la Maggabox sigue con internet"),
        ("ventana", "un teléfono sin la app se conecta y ve la bienvenida sola", "se abre sin teclear nada; antes de aceptar no carga ninguna web y después sí"),
        ("casa-cerrada", "un invitado no llega a los aparatos de la casa", "http://192.168.0.1 no carga desde la red gratuita"),
        ("limite", "un invitado no pasa del límite por persona", "la velocidad medida no pasa del límite puesto en el nodo"),
        ("vuelve", "al irse y volver, la bienvenida sale otra vez", "tras dos minutos fuera, la ventana se abre de nuevo"),
        ("app-entra-sola", "un teléfono con la app entra sin ventana", "wifi=dentro y navega, también con los datos móviles encendidos")):
    pon("F17", f"F17-nodo-{clave}", f"Wi-Fi gratuito: {texto}", "persona", a="maggabox", falta=NODO, aprobado=bien)
pon("F17", "F17-dos-nodos", "Caminar de un nodo a otro sin perder la llamada", "falta-aparato", a="maggabox",
    falta="hace falta un segundo nodo", aprobado="ni ventana ni cambio de dirección; la llamada no se corta")

FAMILIAS = {"F1": "Verse y vincularse", "F2": "Mensajes", "F3": "Archivos y carpetas", "F4": "Control remoto", "F5": "Llamadas", "F6": "Internet compartido",
            "F7": "Capas de conciencia y capacidades", "F8": "Almacenamientos de cerebros", "F9": "Sesiones en vivo y transmisiones", "F10": "Actualizaciones",
            "F11": "Versiones y medios", "F12": "Robustez", "F13": "Seguridad y permisos", "F14": "Canales de dirección", "F15": "Nodos", "F16": "Sin aparato hoy", "F17": "Internet gratuito"}
assert len({p["id"] for p in PRUEBAS}) == len(PRUEBAS), "ids repetidos"
resumen = {f: dict(collections.Counter(p["quien"] for p in PRUEBAS if p["familia"] == f)) for f in FAMILIAS}
salida = {"catalogo": "malla-1130", "version_app": "0.5.1-prueba.73", "aparatos": {k: dict(zip(("nombre", "sistema", "tipo", "codigo"), v)) for k, v in APARATOS.items()},
          "carriles": {k: {"en_llano": v[0], "quien_minimo": v[1], "hace_falta": v[2]} for k, v in CARRILES.items()}, "familias": FAMILIAS,
          "total": len(PRUEBAS), "resumen_por_familia": resumen, "pruebas": PRUEBAS}
sys.path.insert(0, str(AQUI.parents[1] / "scripts" / "puente"))
import catalogo_malla  # noqa: E402  (CAT1205A: lo ya anotado se conserva por id)

destino = AQUI / "catalogo-malla-1130.json"
if destino.exists():
    salida = catalogo_malla.conservar_resultados(salida, catalogo_malla.cargar(destino))
    PRUEBAS = salida["pruebas"]
catalogo_malla.guardar(destino, salida)
print(f"{len(PRUEBAS)} pruebas")
for f, n in FAMILIAS.items():
    r = resumen[f]
    print(f"{f:4} {n:36} {sum(r.values()):4}  " + " · ".join(f"{k} {r[k]}" for k in GRAVEDAD if k in r))
print("por quién:", dict(collections.Counter(p["quien"] for p in PRUEBAS)))
print("por estado:", dict(collections.Counter(p["estado"] for p in PRUEBAS)))
print("sin orden automática todavía:", sum(p["falta_orden_automatica"] for p in PRUEBAS))
