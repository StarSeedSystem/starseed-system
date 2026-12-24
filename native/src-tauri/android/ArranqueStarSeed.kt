// Lo copia native/src-tauri/build.rs en el proyecto Android que genera Tauri (no editar allí).
// Contrato: architecture/apps-nativas-segundo-plano.md §2.3.
package app.starseed.nativa

import android.app.Activity
import android.app.Application
import android.app.usage.NetworkStats
import android.app.usage.NetworkStatsManager
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.ConnectivityManager
import android.net.LinkProperties
import android.net.Network
import android.net.NetworkCapabilities
import android.net.NetworkRequest
import android.net.TrafficStats
import android.net.Uri
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSuggestion
import android.os.Build
import android.os.Bundle
import android.os.FileObserver
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.telephony.TelephonyManager
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.lang.ref.WeakReference
import java.net.InetSocketAddress
import java.security.KeyPairGenerator
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/**
 * Se crea al arrancar el proceso, antes que la actividad (como androidx.startup):
 * arranca el guardián de Rust, escucha la carpeta compartida y vigila cuándo la app está a la
 * vista para arrancar el servicio (Android solo deja arrancarlo con la app visible o al encender).
 */
class ArranqueStarSeed : ContentProvider() {
    override fun onCreate(): Boolean {
        val app = context?.applicationContext ?: return true
        PuenteNativo.arrancarGuardian(app)
        (app as? Application)?.registerActivityLifecycleCallbacks(Vigia)
        Vigia.vigilarCarpeta(app)
        DatosMoviles.vigilar(app)
        RedMedida.vigilar(app)
        WifiGratuito.vigilar(app)
        return true
    }

    override fun query(uri: Uri, projection: Array<String>?, selection: String?, selectionArgs: Array<String>?, sortOrder: String?): Cursor? = null

    override fun getType(uri: Uri): String? = null

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<String>?): Int = 0

    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<String>?): Int = 0
}

/**
 * (INT1222-E) ¿Tiene límite de datos la red por la que sale el aparato? Lo dice Android de cada red (también del Wi-Fi que
 * da otro teléfono) y se apunta en `red.json`, que lee la puerta local: así no se presta internet limitado sin permiso.
 * (VPN1223A) Con ella va si esa red es una VPN, para avisar de que puede esconder las neuronas cercanas.
 * (INT1222-AA) Y si son datos móviles: con una VPN puesta, Android también lo dice de la red que lleva debajo.
 */
object RedMedida : ConnectivityManager.NetworkCallback() {
    private const val ARCHIVO = "red.json"
    private var ctx: Context? = null
    private var apuntado: Triple<Boolean?, Boolean?, Boolean?>? = null
    private var hayApunte = false

    fun vigilar(app: Context) {
        if (ctx != null || Build.VERSION.SDK_INT < 24) return
        ctx = app
        apuntar(null, null, null) // lo de la vez anterior ya no vale
        try {
            (app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).registerDefaultNetworkCallback(this)
        } catch (e: Exception) {
            // Sin esta lectura la web pregunta a la persona, como hasta ahora.
        }
    }

    override fun onCapabilitiesChanged(network: Network, c: NetworkCapabilities) {
        val libre = c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) ||
            (Build.VERSION.SDK_INT >= 30 && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_TEMPORARILY_NOT_METERED))
        apuntar(!libre, c.hasTransport(NetworkCapabilities.TRANSPORT_VPN), c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR))
    }

    override fun onLost(network: Network) = apuntar(null, null, null)

    @Synchronized
    private fun apuntar(medida: Boolean?, vpn: Boolean?, movil: Boolean?) {
        val ahora = Triple(medida, vpn, movil)
        if (hayApunte && ahora == apuntado) return
        hayApunte = true
        apuntado = ahora
        ctx?.let { Archivos.escribir(it, ARCHIVO, JSONObject().put("medida", medida ?: JSONObject.NULL).put("vpn", vpn ?: JSONObject.NULL).put("movil", movil ?: JSONObject.NULL)) }
        DatosMoviles.enUso(movil == true)
    }
}

/**
 * (INT1222-AA) Datos móviles: si están encendidos y cuánto llevan gastado, para la línea del tiempo de «Datos móviles». Lo
 * lee la puerta local en `datos-moviles.json`. Nada de esto pide permiso: `aparato` es lo del teléfono entero desde que se
 * encendió y `tramos`, lo de StarSeed en los últimos días, que Android guarda también con la app cerrada.
 */
object DatosMoviles {
    private const val ARCHIVO = "datos-moviles.json"
    private const val CADA_MS = 60_000L
    private const val VENTANA_MS = 8 * 24 * 3_600_000L
    private var ctx: Context? = null
    private var hilo: Handler? = null
    @Volatile private var usandose = false

    fun vigilar(app: Context) {
        if (ctx != null) return
        ctx = app
        hilo = Handler(HandlerThread("starseed-datos-moviles").apply { start() }.looper)
        medir()
    }

    /** Cambió la red por la que sale el aparato. Cada minuto se mide solo mientras sean datos móviles. */
    fun enUso(si: Boolean) {
        usandose = si
        medir()
    }

    fun medir() {
        val h = hilo ?: return
        h.removeCallbacksAndMessages(null)
        h.post {
            apuntar()
            if (usandose) h.postDelayed({ medir() }, CADA_MS)
        }
    }

    private fun apuntar() {
        val c = ctx ?: return
        val ahora = System.currentTimeMillis()
        val total = TrafficStats.getMobileRxBytes() + TrafficStats.getMobileTxBytes()
        val j = JSONObject()
        j.put("en", ahora)
        j.put("arranque", ahora - SystemClock.elapsedRealtime())
        j.put("encendidos", encendidos(c) ?: JSONObject.NULL)
        j.put("aparato", if (total >= 0) total else JSONObject.NULL)
        j.put("tramos", tramos(c, ahora) ?: JSONObject.NULL)
        Archivos.escribir(c, ARCHIVO, j)
    }

    /** El interruptor de datos móviles, con una SIM puesta. `null`: este aparato no lo dice. */
    private fun encendidos(c: Context): Boolean? = try {
        val t = c.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
        if (t == null || Build.VERSION.SDK_INT < 26) null else t.simState == TelephonyManager.SIM_STATE_READY && t.isDataEnabled
    } catch (e: Exception) {
        null
    }

    /** `[[inicio, fin, bytes], …]` de StarSeed por datos móviles. Preguntar por la propia app no pide permiso. */
    private fun tramos(c: Context, ahora: Long): JSONArray? {
        if (Build.VERSION.SDK_INT < 23) return null
        var uso: NetworkStats? = null
        return try {
            val n = c.getSystemService(Context.NETWORK_STATS_SERVICE) as NetworkStatsManager
            @Suppress("DEPRECATION")
            uso = n.queryDetailsForUid(ConnectivityManager.TYPE_MOBILE, null, ahora - VENTANA_MS, ahora, Process.myUid())
            val sumas = java.util.TreeMap<Long, LongArray>()
            val b = NetworkStats.Bucket()
            while (uso != null && uso.hasNextBucket()) {
                uso.getNextBucket(b)
                val s = sumas.getOrPut(b.startTimeStamp) { longArrayOf(b.endTimeStamp, 0L) }
                s[1] += b.rxBytes + b.txBytes
            }
            val lista = JSONArray()
            for ((inicio, s) in sumas) if (s[1] > 0) lista.put(JSONArray().put(inicio).put(s[0]).put(s[1]))
            lista
        } catch (e: Exception) {
            null
        } finally {
            uso?.close()
        }
    }
}

/**
 * (INT1222-C) Wi-Fi gratuito de StarSeed: Android se conecta solo cuando no hay otro guardado cerca y la app entra sin
 * abrir la ventana, demostrando que está instalada. Va aquí y no en Node porque, con datos móviles puestos, un Wi-Fi sin
 * paso todavía no es la red por la que sale la app: hay que pedírselo a esa red. Solo con los términos aceptados: la
 * puerta local lo deja en `gratuito.json`; aquí se contesta en `wifi-gratuito.json`. Mismo trato que `entrarWifiGratuito`
 * de puerta.cjs, con clave P-256 nueva en cada entrada (Android no trae Ed25519 hasta la versión 13).
 */
object WifiGratuito : ConnectivityManager.NetworkCallback() {
    const val PERMISO = "gratuito.json"
    private const val ESTADO = "wifi-gratuito.json"
    private const val NOMBRE = "StarSeed Internet Libre"
    private const val PUERTA = "10.83.0.1"
    private var ctx: Context? = null
    @Volatile private var red: Network? = null
    private var apuntado: String? = null

    fun vigilar(app: Context) {
        if (ctx != null || Build.VERSION.SDK_INT < 24) return
        ctx = app
        apuntar("fuera")
        try {
            val soloWifi = NetworkRequest.Builder().addTransportType(NetworkCapabilities.TRANSPORT_WIFI).build()
            (app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).registerNetworkCallback(soloWifi, this)
        } catch (e: Exception) {
            // Queda la ventana del sistema, como para cualquier aparato.
        }
        aplicar()
    }

    private fun permitido(): Boolean = ctx?.let { Archivos.leer(it, PERMISO)?.optBoolean("activo", false) } ?: false

    /** Sugiere (o retira) el Wi-Fi a Android. La primera vez Android pregunta si StarSeed puede sugerir redes. */
    fun aplicar() {
        val c = ctx ?: return
        val si = permitido()
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                val wifi = c.getSystemService(Context.WIFI_SERVICE) as WifiManager
                val sugerencias = listOf(WifiNetworkSuggestion.Builder().setSsid(NOMBRE).build())
                if (si) wifi.addNetworkSuggestions(sugerencias) else wifi.removeNetworkSuggestions(sugerencias)
            } catch (e: Exception) {
                // Sin sugerencia, la persona elige el Wi-Fi a mano una vez y Android lo recuerda.
            }
        }
        red?.let { if (si) entrarSiempre(it) }
    }

    override fun onLinkPropertiesChanged(network: Network, lp: LinkProperties) {
        val esta = lp.linkAddresses.any { it.address.hostAddress?.startsWith("10.83.") == true }
        if (!esta) {
            if (network == red) onLost(network)
            return
        }
        if (network == red) return
        red = network
        if (permitido()) entrarSiempre(network)
    }

    override fun onLost(network: Network) {
        if (network != red) return
        red = null
        apuntar("fuera")
    }

    @Volatile private var hilo: Thread? = null

    /** Mientras siga en ese Wi-Fi: si el nodo se reinicia o cambia, vuelve a entrar sola. */
    @Synchronized
    private fun entrarSiempre(network: Network) {
        if (hilo?.isAlive == true) return
        hilo = Thread({
            var r: Network? = network
            while (r != null && permitido()) {
                val antes = apuntado
                val ahora = entrar(r)
                if (r == red) apuntar(ahora)
                if (ahora == "dentro" && antes != "dentro") {
                    // Que Android compruebe ya la red y retire su aviso de «Inicia sesión».
                    try {
                        (ctx?.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager)?.reportNetworkConnectivity(r, true)
                    } catch (e: Exception) {
                        // Lo comprobará él a su ritmo.
                    }
                }
                Thread.sleep(10_000)
                r = red
            }
        }, "starseed-wifi-gratuito").apply { isDaemon = true; start() }
    }

    private fun entrar(r: Network): String {
        val c = pedir(r, "GET", "/api/captivo") ?: return "fuera"
        if (!c.has("captive")) return "fuera"
        if (!c.optBoolean("captive") && c.optString("starseed") != "invitado") return "dentro"
        val siNo = if (c.optBoolean("captive")) "no" else "dentro" // ya navegaba sin la app: solo se queda sin la capacidad de más
        val reto = pedir(r, "GET", "/instalado/reto") ?: return siNo
        return try {
            val claves = KeyPairGenerator.getInstance("EC").apply { initialize(ECGenParameterSpec("secp256r1")) }.generateKeyPair()
            val firma = Signature.getInstance("SHA256withECDSA").run {
                initSign(claves.private)
                update("starseed-internet-gratuito|${reto.getString("reto")}|${reto.getString("mac")}".toByteArray())
                sign()
            }
            val cuerpo = JSONObject().put("reto", reto.getString("reto"))
                .put("clave", Base64.encodeToString(claves.public.encoded, Base64.NO_WRAP))
                .put("firma", Base64.encodeToString(firma, Base64.NO_WRAP))
            if (pedir(r, "POST", "/instalado", cuerpo.toString())?.optBoolean("ok") == true) "dentro" else siNo
        } catch (e: Exception) {
            siNo
        }
    }

    /** Petición a mano por la red del Wi-Fi: el portal va sin cifrar y Android no deja a la app usar HTTP de otra forma. */
    private fun pedir(r: Network, metodo: String, ruta: String, cuerpo: String = ""): JSONObject? = try {
        r.socketFactory.createSocket().use { s ->
            s.connect(InetSocketAddress(PUERTA, 80), 4000)
            s.soTimeout = 5000
            val b = cuerpo.toByteArray()
            val cabecera = "$metodo $ruta HTTP/1.0\r\nHost: $PUERTA\r\nContent-Type: application/json\r\nContent-Length: ${b.size}\r\nConnection: close\r\n\r\n"
            s.getOutputStream().apply { write(cabecera.toByteArray() + b); flush() }
            val entrada = s.getInputStream()
            val trozo = ByteArray(2048)
            val todo = ByteArrayOutputStream()
            while (todo.size() < 8192) {
                val n = entrada.read(trozo)
                if (n < 0) break
                todo.write(trozo, 0, n)
            }
            JSONObject(todo.toString("UTF-8").substringAfter("\r\n\r\n"))
        }
    } catch (e: Exception) {
        null
    }

    @Synchronized
    private fun apuntar(estado: String) {
        if (estado == apuntado) return
        apuntado = estado
        ctx?.let { Archivos.escribir(it, ESTADO, JSONObject().put("estado", estado)) }
    }
}

/** Atiende lo que la web pide por archivos (preferencia y peticiones) y arranca el servicio a la vista. */
object Vigia : Application.ActivityLifecycleCallbacks {
    private var actual: WeakReference<Activity>? = null
    private var observador: FileObserver? = null
    private val principal = Handler(Looper.getMainLooper())

    fun vigilarCarpeta(ctx: Context) {
        if (observador != null) return
        val dir = PuenteNativo.dir(ctx)
        @Suppress("DEPRECATION")
        val o = object : FileObserver(dir.absolutePath, FileObserver.CLOSE_WRITE or FileObserver.MOVED_TO) {
            override fun onEvent(event: Int, path: String?) {
                when (path) {
                    Archivos.PREFERENCIA -> principal.post { aplicarPreferencia(ctx) }
                    Archivos.PETICION -> principal.post { atenderPeticion(ctx) }
                    WifiGratuito.PERMISO -> principal.post { WifiGratuito.aplicar() }
                }
            }
        }
        o.startWatching()
        observador = o
    }

    private fun aVista(): Activity? = actual?.get()

    fun aplicarPreferencia(ctx: Context) {
        if (Archivos.activo(ctx)) {
            if (aVista() != null) ServicioAntenas.arrancar(ctx)
        } else {
            ServicioAntenas.parar(ctx)
            Archivos.escribirServicio(ctx, false, "Segundo plano apagado por ti: las antenas solo viven con la app abierta.")
        }
    }

    private fun atenderPeticion(ctx: Context) {
        val a = aVista() ?: return
        val p = Archivos.leer(ctx, Archivos.PETICION) ?: return
        File(PuenteNativo.dir(ctx), Archivos.PETICION).delete()
        when (p.optString("accion")) {
            "bateria" -> pedirBateria(a)
            "ajustes" -> abrirAjustes(a)
            else -> {
                // (PER1108A) «permiso:<id>»: uno cada vez, lo pide el asistente del primer arranque.
                val accion = p.optString("accion")
                if (accion.startsWith("permiso:")) pedirPermiso(a, accion.removePrefix("permiso:"))
                // (PER1111S) «panel:<id>»: la pantalla EXACTA de Ajustes de un acceso especial. Solo se abre;
                // lo concede la persona allí y el estado se relee al volver (onActivityResumed).
                if (accion.startsWith("panel:")) abrirPanel(a, accion.removePrefix("panel:"))
            }
        }
    }

    // (PER1108A) Permisos del primer arranque. Micrófono, cámara y notificaciones son permisos de
    // tiempo de ejecución; «Instalar apps desconocidas» es una pantalla de Ajustes (la usa el
    // actualizador). El resultado se ve al volver a la app: onActivityResumed reescribe servicio.json.
    private fun pedirPermiso(a: Activity, id: String) {
        val ctx = a.applicationContext
        val permiso: String? = when (id) {
            "microfono" -> android.Manifest.permission.RECORD_AUDIO
            "camara" -> android.Manifest.permission.CAMERA
            "notificaciones" -> if (android.os.Build.VERSION.SDK_INT >= 33) "android.permission.POST_NOTIFICATIONS" else null
            else -> null
        }
        if (id == "instalar") {
            if (android.os.Build.VERSION.SDK_INT >= 26 && !ctx.packageManager.canRequestPackageInstalls()) {
                try {
                    a.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.packageName)))
                } catch (e: Exception) {
                    abrirAjustes(a)
                }
            }
            return
        }
        if (permiso == null) {
            Archivos.escribirServicio(ctx, ServicioAntenas.vivo, ServicioAntenas.motivo)
            return
        }
        if (ctx.checkSelfPermission(permiso) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            Archivos.escribirServicio(ctx, ServicioAntenas.vivo, ServicioAntenas.motivo)
            return
        }
        try {
            a.requestPermissions(arrayOf(permiso), 4731)
        } catch (e: Exception) {
            abrirAjustes(a)
        }
    }

    // (PER1111S) Pantallas de accesos especiales. Las mismas ids que PANELES_ANDROID de permisos_sistema.rs.
    // Cada una con su guarda de SDK; si la pantalla no existe en este aparato, la ficha de la app.
    private fun abrirPanel(a: Activity, id: String) {
        val paquete = Uri.parse("package:" + a.packageName)
        val sdk = android.os.Build.VERSION.SDK_INT
        val intento: Intent? = when (id) {
            "accesibilidad" -> {
                // (FAC1116) Intento de la ficha del propio servicio (Android 14+ en algunos fabricantes); si el aparato no la
                // tiene, la lista de Accesibilidad de siempre. La persona activa el servicio en ambos casos.
                val ficha = Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
                    .putExtra("android.intent.extra.COMPONENT_NAME", a.packageName + "/app.starseed.nativa.ServicioControlEntrada")
                try {
                    a.startActivity(ficha)
                    return
                } catch (e: Exception) {
                    Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                }
            }
            // (FAC1116) «Permitir ajustes restringidos» NO tiene pantalla propia: vive en el menú ⋮ de la ficha de la app.
            "ajustes-restringidos" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.packageName))
            "instalar" -> if (sdk >= 26) Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, paquete) else null
            "llamadas" -> if (sdk >= 34) Intent("android.settings.MANAGE_APP_USE_FULL_SCREEN_INTENT", paquete) else null
            "superposicion" -> if (sdk >= 23) Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, paquete) else null
            "no-molestar" -> if (sdk >= 23) Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS) else null
            "escribir-ajustes" -> if (sdk >= 23) Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, paquete) else null
            "todos-archivos" -> if (sdk >= 30) Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, paquete) else null
            "notificaciones" -> if (sdk >= 26) Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.packageName) else null
            // Micrófono, cámara, ubicación y dispositivos cercanos: la ficha de la app (Permisos). Android no deja ir más hondo.
            "app" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, paquete)
            "bateria" -> { pedirBateria(a); return }
            // (INT1222-V) Dos pantallas del sistema, no de la app: si el aparato no las tiene, la de redes.
            "compartir-wifi" -> { abrirLaPrimera(a, Intent("android.settings.TETHER_SETTINGS"), Intent().setClassName("com.android.settings", "com.android.settings.TetherSettings"), Intent(Settings.ACTION_WIRELESS_SETTINGS)); return }
            "vincular-bluetooth" -> { abrirLaPrimera(a, Intent(Settings.ACTION_BLUETOOTH_SETTINGS), Intent(Settings.ACTION_WIRELESS_SETTINGS)); return }
            // (INT1222-AA) El panel con el interruptor de datos móviles y el del Wi-Fi, encima de la app. Ninguna app puede apagarlos.
            "datos-moviles" -> { abrirLaPrimera(a, Intent("android.settings.panel.action.INTERNET_CONNECTIVITY"), Intent("android.settings.DATA_USAGE_SETTINGS"), Intent(Settings.ACTION_WIRELESS_SETTINGS)); return }
            // (PIN1224A) Lo que mantiene viva la malla en segundo plano.
            "datos-segundo-plano" -> if (sdk >= 24) Intent(Settings.ACTION_IGNORE_BACKGROUND_DATA_RESTRICTIONS_SETTINGS, paquete) else null
            "sin-pausa" -> if (sdk >= 30) Intent(Intent.ACTION_AUTO_REVOKE_PERMISSIONS, paquete) else null
            "alarmas" -> if (sdk >= 31) Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, paquete) else null
            // (VPN1224B) El aviso de Android para la VPN, y la pantalla donde se deja «siempre activa».
            "vpn" -> { try { android.net.VpnService.prepare(a)?.let { a.startActivityForResult(it, 47151) } } catch (e: Exception) {}; return }
            "vpn-ajustes" -> if (sdk >= 24) Intent(Settings.ACTION_VPN_SETTINGS) else null
            else -> null
        }
        if (intento == null) {
            abrirAjustes(a)
            return
        }
        try {
            a.startActivity(intento)
        } catch (e: Exception) {
            abrirAjustes(a)
        }
    }

    private fun abrirLaPrimera(a: Activity, vararg intentos: Intent) {
        for (i in intentos) {
            try {
                a.startActivity(i)
                return
            } catch (e: Exception) {
                // Este aparato no la tiene o no deja abrirla: la siguiente.
            }
        }
        abrirAjustes(a)
    }

    // (MIC1108A) La ficha de la app en Ajustes: Permisos › Micrófono, Cámara y Dispositivos cercanos
    // (auriculares Bluetooth). Lo pide la web con `medios_abrir_ajustes` cuando Android dijo que no.
    private fun abrirAjustes(a: Activity) {
        try {
            a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.packageName)))
        } catch (e: Exception) {
            try {
                a.startActivity(Intent(Settings.ACTION_SETTINGS))
            } catch (e2: Exception) {
                // Sin pantalla de ajustes: la web ya explicó dónde está el permiso.
            }
        }
    }

    private fun pedirBateria(a: Activity) {
        try {
            a.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + a.packageName)))
        } catch (e: Exception) {
            try {
                a.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
            } catch (e2: Exception) {
                // Sin pantalla de batería en este Android: la web lo dirá con servicio.json.
            }
        }
    }

    override fun onActivityResumed(activity: Activity) {
        actual = WeakReference(activity)
        val ctx = activity.applicationContext
        if (Archivos.activo(ctx)) ServicioAntenas.arrancar(ctx)
        // Al volver de Ajustes, los permisos pueden haber cambiado: se reescribe el estado.
        Archivos.escribirServicio(ctx, ServicioAntenas.vivo, ServicioAntenas.motivo)
        DatosMoviles.medir() // al volver del panel, el interruptor puede haber cambiado
        atenderPeticion(ctx)
    }

    override fun onActivityPaused(activity: Activity) {
        if (actual?.get() === activity) actual = null
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}

    override fun onActivityStarted(activity: Activity) {}

    override fun onActivityStopped(activity: Activity) {}

    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

    override fun onActivityDestroyed(activity: Activity) {}
}
