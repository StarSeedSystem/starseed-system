// RAD1217B · Escaneo de Wi-Fi para el espectrograma del Router (StarSeed OS en Android).
// ⚠️ ESCRITO, SIN CABLEAR NI COMPILAR: necesita una compilación de prueba de la app que solo aprueba Maggasukha.
// Para cablearlo (en la misma tanda que la compilación):
//   1. build.rs: copiarlo al proyecto Android como los demás Kotlin (patrón de ubicacion_android / nfc_android).
//   2. ServicioAntenas.kt: `EscaneoRadioStarSeed.arrancar(this)` al iniciar y `parar()` al cerrar.
//   3. Permisos: usa los que ya pide el enlace Wi-Fi (ACCESS_FINE_LOCATION hasta Android 12, NEARBY_WIFI_DEVICES
//      desde el 13). Sin permiso escribe «sin-permiso» y la web lo dice; nunca inventa redes.
// Contrato del archivo: native/src-tauri/src/radio_escaneo_logica.rs (`leer_android`) → orden `radio_escaneo`.
package app.starseed.nativa

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.net.wifi.ScanResult
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

object EscaneoRadioStarSeed {
    private const val ARCHIVO = "radio_escaneo.json"
    /** Android limita startScan() a 4 cada 2 minutos en primer plano: cada 30 s y, si lo frena, vale la caché. */
    private const val CADA_MS = 30_000L
    private const val TOPE = 128

    private val principal = Handler(Looper.getMainLooper())
    @Volatile private var activo = false

    fun arrancar(ctx: Context) {
        if (activo) return
        activo = true
        val app = ctx.applicationContext
        val paso = object : Runnable {
            override fun run() {
                if (!activo) return
                try { escanear(app) } catch (_: Throwable) { /* nunca tumba el servicio */ }
                principal.postDelayed(this, CADA_MS)
            }
        }
        principal.post(paso)
    }

    fun parar() { activo = false }

    private fun permiso(ctx: Context): Boolean {
        val p = if (Build.VERSION.SDK_INT >= 33) Manifest.permission.NEARBY_WIFI_DEVICES else Manifest.permission.ACCESS_FINE_LOCATION
        return ctx.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    }

    /** Ancho del canal: ScanResult.CHANNEL_WIDTH_* (API 23+) → MHz. */
    private fun anchoMhz(r: ScanResult): Any = if (Build.VERSION.SDK_INT < 23) JSONObject.NULL else when (r.channelWidth) {
        ScanResult.CHANNEL_WIDTH_20MHZ -> 20
        ScanResult.CHANNEL_WIDTH_40MHZ -> 40
        ScanResult.CHANNEL_WIDTH_80MHZ, ScanResult.CHANNEL_WIDTH_80MHZ_PLUS_MHZ -> 80
        ScanResult.CHANNEL_WIDTH_160MHZ -> 160
        else -> JSONObject.NULL
    }

    private fun escanear(ctx: Context) {
        val wm = ctx.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val wifi = JSONObject()
        when {
            wm == null -> wifi.put("estado", "no-disponible").put("motivo", "Este aparato no tiene Wi-Fi.").put("redes", JSONArray())
            !wm.isWifiEnabled -> wifi.put("estado", "apagado").put("motivo", "El Wi-Fi está apagado.").put("redes", JSONArray())
            !permiso(ctx) -> wifi.put("estado", "sin-permiso").put("motivo", "Android pide permiso de dispositivos Wi-Fi cercanos para ver las redes.").put("redes", JSONArray())
            else -> {
                @Suppress("DEPRECATION") try { wm.startScan() } catch (_: Throwable) { }
                val redes = JSONArray()
                // Solo frecuencia, ancho y RSSI: ni SSID ni BSSID (privacidad; para el espectro no hacen falta)
                for (r in wm.scanResults.take(TOPE)) {
                    redes.put(JSONObject()
                        .put("canal", JSONObject.NULL).put("banda", JSONObject.NULL)
                        .put("frecuencia_mhz", r.frequency).put("ancho_mhz", anchoMhz(r))
                        .put("rssi_dbm", r.level).put("ruido_dbm", JSONObject.NULL))
                }
                wifi.put("estado", "ok").put("motivo", "WifiManager (últimas redes vistas)").put("redes", redes)
            }
        }
        val j = JSONObject().put("v", 1).put("medido_ms", System.currentTimeMillis()).put("plataforma", "android")
            .put("wifi", wifi).put("ble", JSONObject.NULL)
        val d = PuenteNativo.dir(ctx)
        val tmp = File(d, "$ARCHIVO.tmp")
        tmp.writeText(j.toString())
        if (!tmp.renameTo(File(d, ARCHIVO))) tmp.delete()
    }
}
