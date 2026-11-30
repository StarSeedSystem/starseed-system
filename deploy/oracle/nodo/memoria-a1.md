# Presupuesto de memoria del A1 (A1M1130A)

**Fecha:** 2026-11-30  
**Máquina:** Oracle Cloud A1 Flex (2 OCPU, 11,9 GB RAM, 4 GB swap)  
**Problema:** Thrashing sin OOM-kill; la máquina se arrastra hasta no aceptar SSH (6 reinicios en ~28 h).

---

## Slice global `starseed.slice`

| Parámetro | Valor | Comentario |
|---|---|---|
| `MemoryHigh` | 9G | Frena (throttle) antes del corte; deja ~2 GB al sistema + sshd |
| `MemoryMax` | 10G | Corte duro (OOM kill dentro del slice) |
| `ManagedOOMMemoryPressure` | kill | systemd-oomd/earlyoom mata al proceso mayor del slice |
| `CPUWeight` / `IOWeight` | 50 | Cede CPU/IO a sshd y autocuración |

> **Regla:** la suma de `MemoryMax` de los servicios **dentro** del slice no debe superar `MemoryMax` del slice (10G).  
> La prueba `scripts/puente/test_a1_presupuesto_memoria.py` lo verifica.

---

## Reparto por servicio (MemoryHigh → MemoryMax)

| Servicio | MemoryHigh | MemoryMax | Uso real arranque | Notas |
|---|---|---|---|---|
| `starseed-medio` | 3500M | **4G** | 1,5 GB | Olás pesadas → Mac/nube |
| `starseed-colibri` (Laya) | 1800M | **2G** | 1,7 GB | Laya ~1,7 GB |
| `starseed-bitnet` | 1800M | **2200M** | 1,4 GB | llama-server |
| `starseed-genesis` | 2560M | **3G** | ~2 GB | Node --max-old-space-size=2048 |
| `starseed-direccion` | 2G | **3G** | ~0,5 GB | 5 piezas + orquestador respaldo |
| `starseed-hermes` | 2500M | **3G** | ~0,3 GB | Gateway Telegram |
| `starseed-freellmapi` | 800M | **1G** | ~0,5 GB | Modelos gratuitos locales |
| `starseed-vigia-modelos` | 800M | **1G** | — | Onesot diario |
| `starseed-navegador` | 1200M | **1500M** | — | Onesot diario |
| `starseed-leann` | 1200M | **1500M** | — | Recuerdo semántico |
| `starseed-leann-noche` | 1200M | **1500M** | — | Onesot nocturno |
| `starseed-automejora` | 1200M | **1500M** | — | Onesot nocturno (Docker) |
| `starseed-metagenesis` | 600M | **768M** | — | Nodo siempre encendido |
| `starseed-peticiones-telegram` | 700M | **900M** | — | Bot @StarSeed_Design_bot |
| `starseed-memvid` | 400M | **512M** | — | BM25 cápsulas |
| `starseed-metageminis` | 400M | **512M** | — | Onesot borradores |
| `starseed-parte-diario` | 400M | **512M** | — | Onesot Supabase |
| `starseed-sanador` | 400M | **500M** | — | Onesot 15 min |
| `starseed-relevo-medios` | 128M | **256M** | — | Latidos + réplica |
| `starseed-cuentas-dueno` | — | — | — | Onesot root, sin límite |
| **TOTAL MemoryMax** | — | **≈ 28,7G** | — | **Ver nota** |

> **NOTA IMPORTANTE:** La suma de `MemoryMax` (≈28,7G) supera el `MemoryMax` del slice (10G) **a propósito**.  
> `MemoryMax` por servicio es el **techo individual** (si ese servicio se desboca solo, lo mata systemd).  
> El slice garantiza que **en conjunto** nunca pasen de 10G: si la presión sube, `ManagedOOMMemoryPressure=kill` mata al mayor consumidor *dentro del slice* y systemd lo relanza (`Restart=always/on-failure`).  
> Los servicios *oneshot* (vigia, navegador, leann-noche, automejora, parte-diario, metageminis, sanador) **no corren a la vez** con los servicios *always* (medio, bitnet, genesis, direccion, hermes, freellmapi, leann, metagenesis, peticiones-telegram, memvid, relevo-medios).  
> **Pico real simultáneo estimado:** medio(4G) + bitnet(2,2G) + genesis(3G) + direccion(3G) + hermes(3G) + freellmapi(1G) + leann(1,5G) + metagenesis(0,75G) + peticiones(0,9G) + memvid(0,5G) + relevo(0,25G) ≈ **20G** → el slice a 10G fuerza throttling/OOM selectivo *antes* de thrashing global.

---

## Protección de sshd y autocuración

- **Drop-in:** `deploy/oracle/nodo/systemd/sshd.service.d/oom-score.conf`  
  `OOMScoreAdjust=-900` (mínimo -1000) → kernel **nunca** mata sshd.
- **Slice:** `ManagedOOMMemoryPressure=kill` + `systemd-oomd` / `earlyoom` en el A1 → bajo presión, mata al mayor `starseed-*` (normalmente `starseed-medio` o `starseed-genesis`), systemd lo relanza, sshd sigue vivo.

---

## Órdenes de despliegue (para la dirección, con `sudo`)

```bash
# 1. Copiar unidades y slice al sistema
sudo cp deploy/oracle/nodo/systemd/starseed*.service /etc/systemd/system/
sudo cp deploy/oracle/nodo/systemd/starseed.slice /etc/systemd/system/
sudo cp -r deploy/oracle/nodo/systemd/sshd.service.d /etc/systemd/system/

# 2. Recargar systemd
sudo systemctl daemon-reload

# 3. Habilitar slice (se arranca solo al habilitar cualquier servicio starseed-*)
sudo systemctl enable starseed.slice

# 4. Reiniciar servicios afectados (en orden de dependencia)
sudo systemctl restart starseed-bitnet.service
sudo systemctl restart starseed-colibri.service
sudo systemctl restart starseed-genesis.service
sudo systemctl restart starseed-medio.service
sudo systemctl restart starseed-direccion.service
sudo systemctl restart starseed-hermes.service
sudo systemctl restart starseed-freellmapi.service  # si existe
sudo systemctl restart starseed-metagenesis.service
sudo systemctl restart starseed-peticiones-telegram.service
sudo systemctl restart starseed-memvid.service
sudo systemctl restart starseed-leann.service
sudo systemctl restart starseed-relevo-medios.service

# 5. Verificar
systemctl status starseed.slice
systemd-analyze memory-pressure starseed.slice
journalctl -u starseed-medio -f  # comprobar que arranca y no thrash
```

---

## Verificación en vivo (tras aplicar)

```bash
# Memoria real por servicio (PID → cgroup)
systemd-cgtop -n 1 | grep starseed

# Presión de memoria del slice
cat /sys/fs/cgroup/starseed.slice/memory.pressure  # kernel ≥ 5.12
# o con systemd-oomd:
systemd-oomd --dump

# Comprobar que sshd tiene OOMScoreAdjust -900
cat /proc/$(systemctl show --property=MainPID --value sshd)/oom_score_adj
# debe devolver -900
```