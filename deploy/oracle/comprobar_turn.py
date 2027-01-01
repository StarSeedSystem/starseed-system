#!/usr/bin/env python3
"""PUE0101B · Comprueba desde fuera el puente de llamadas de un nodo (deploy/oracle/nodo-turn.sh).

    ssh <nodo> sudo nodo-turn.sh secreto | python3 comprobar_turn.py <ip-pública>

El secreto entra por la tubería y no se escribe. Sale con 0 si dos clientes se hablan por el puente (UDP y TCP), si una
clave mala no entra y si el puente se niega a llevar datos a redes internas.
"""
import base64, hashlib, hmac, os, socket, struct, sys, time

GALLETA = 0x2112A442
ASIGNAR, PERMISO, ENVIAR, DATOS, CERRAR = 0x003, 0x008, 0x016, 0x017, 0x004
INTERNAS = ["169.254.169.254", "127.0.0.1", "10.0.0.1", "10.84.0.1", "172.17.0.1", "192.168.1.1", "100.64.0.1", "0.0.0.0"]


def atributo(tipo, valor):
    return struct.pack("!HH", tipo, len(valor)) + valor + b"\0" * (-len(valor) % 4)


def direccion(ip, puerto):
    return struct.pack("!BBHI", 0, 1, puerto ^ (GALLETA >> 16), struct.unpack("!I", socket.inet_aton(ip))[0] ^ GALLETA)


def leer_direccion(v):
    _, _, p, i = struct.unpack("!BBHI", v[:8])
    return socket.inet_ntoa(struct.pack("!I", i ^ GALLETA)), p ^ (GALLETA >> 16)


def mensaje(tipo, tid, cuerpo, clave=None):
    if clave:
        cab = struct.pack("!HHI", tipo, len(cuerpo) + 24, GALLETA) + tid
        cuerpo += atributo(0x0008, hmac.new(clave, cab + cuerpo, hashlib.sha1).digest())
    return struct.pack("!HHI", tipo, len(cuerpo), GALLETA) + tid + cuerpo


def leer(datos):
    tipo, largo = struct.unpack("!HH", datos[:4])
    attrs, i = {}, 20
    while i + 4 <= 20 + largo:
        t, n = struct.unpack("!HH", datos[i:i + 4])
        attrs.setdefault(t, datos[i + 4:i + 4 + n])
        i += 4 + n + (-n % 4)
    return tipo, datos[8:20], attrs


class Cliente:
    def __init__(self, host, secreto, tcp=False):
        self.tcp = tcp
        self.s = socket.socket(socket.AF_INET, socket.SOCK_STREAM if tcp else socket.SOCK_DGRAM)
        self.s.settimeout(3)
        self.s.connect((host, 3478))
        self.usuario = f"{int(time.time()) + 600}:comprobacion".encode()
        self.pase = base64.b64encode(hmac.new(secreto, self.usuario, hashlib.sha1).digest())
        self.realm = self.nonce = self.clave = None

    def _exacto(self, n):
        b = b""
        while len(b) < n:
            t = self.s.recv(n - len(b))
            if not t:
                raise OSError("conexión cerrada")
            b += t
        return b

    def recibir(self):
        if not self.tcp:
            return leer(self.s.recv(2048))
        cab = self._exacto(20)
        return leer(cab + self._exacto(struct.unpack("!H", cab[2:4])[0]))

    def pedir(self, tipo, cuerpo, repetir=True):
        """Código de error (0 si va bien) y atributos."""
        tid, extra = os.urandom(12), b""
        if self.clave:
            extra = atributo(0x0006, self.usuario) + atributo(0x0014, self.realm) + atributo(0x0015, self.nonce)
        paquete = mensaje(tipo, tid, cuerpo + extra, self.clave)
        for _ in range(1 if self.tcp else 3):
            self.s.sendall(paquete)
            try:
                while True:
                    t, id_, a = self.recibir()
                    if id_ == tid:
                        break
            except socket.timeout:
                continue
            codigo = a[0x0009][2] * 100 + a[0x0009][3] if 0x0009 in a else 0
            if codigo in (401, 438) and repetir:
                self.realm, self.nonce = a[0x0014], a[0x0015]
                self.clave = hashlib.md5(self.usuario + b":" + self.realm + b":" + self.pase).digest()
                return self.pedir(tipo, cuerpo, False)
            return codigo, a
        return -1, {}

    def asignar(self):
        codigo, a = self.pedir(ASIGNAR, atributo(0x0019, bytes([17, 0, 0, 0])))
        self.rele = leer_direccion(a[0x0016]) if 0x0016 in a else None
        return codigo

    def permiso(self, ip):
        return self.pedir(PERMISO, atributo(0x0012, direccion(ip, 9)))[0]

    def enviar(self, destino, datos):
        self.s.sendall(mensaje(ENVIAR, os.urandom(12), atributo(0x0012, direccion(*destino)) + atributo(0x0013, datos)))

    def cerrar(self):
        self.pedir(CERRAR, atributo(0x000D, bytes(4)))
        self.s.close()


def main():
    if len(sys.argv) < 2 or sys.stdin.isatty():
        sys.exit(__doc__)
    host, secreto = sys.argv[1], sys.stdin.buffer.read().strip()
    bien = True

    def parte(nombre, ok, detalle=""):
        nonlocal bien
        bien &= bool(ok)
        print(f"{'ok ' if ok else 'MAL'} {nombre}{' · ' + detalle if detalle else ''}", flush=True)

    malo = Cliente(host, b"otra-cosa")
    parte("una clave mala no entra", malo.asignar() == 401)
    for tcp in (False, True):
        via = "TCP" if tcp else "UDP"
        a, b = Cliente(host, secreto, tcp), Cliente(host, secreto)
        ca, cb = a.asignar(), b.asignar()
        if ca or cb:
            parte(f"puente por {via}", False, f"no asigna ({ca}, {cb})")
            continue
        parte(f"puente por {via}", a.rele[0] == host and 49160 <= a.rele[1] <= 49200, f"puerto {a.rele[1]}")
        a.permiso(host), b.permiso(host)
        llegan, t0, tiempos = 0, 0, []
        for i in range(20):
            t0 = time.time()
            a.enviar(b.rele, b"hola %d" % i)
            try:
                while True:
                    t, _, at = b.recibir()
                    if t == DATOS and at.get(0x0013) == b"hola %d" % i:
                        break
                llegan += 1
                tiempos.append((time.time() - t0) * 1000)
            except socket.timeout:
                pass
        parte(f"dos clientes se hablan, entrada por {via}", llegan >= 18,
              f"{llegan}/20" + (f", {sorted(tiempos)[len(tiempos) // 2]:.0f} ms" if tiempos else ""))
        if not tcp:
            for ip in INTERNAS:
                codigo = a.permiso(ip)
                parte(f"se niega a ir a {ip}", codigo == 403, str(codigo))
        a.cerrar(), b.cerrar()
    sys.exit(0 if bien else 1)


if __name__ == "__main__":
    main()
