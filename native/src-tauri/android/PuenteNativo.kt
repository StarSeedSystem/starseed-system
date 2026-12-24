// Lo copia native/src-tauri/build.rs en el proyecto Android que genera Tauri (no editar allí).
// Contrato: architecture/apps-nativas-segundo-plano.md §2.3.
package app.starseed.nativa

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.PowerManager
import org.json.JSONObject
import java.io.File

/**
 * Puente entre Android y el guardián de antenas escrito en Rust (antenas.rs).
 * El guardián vive en hilos del PROCESO: mientras el servicio en primer plano mantenga vivo
 * el proceso, los faros y las sondas siguen aunque la ventana esté cerrada.
 */
object PuenteNativo {
    private const val LIBRERIA = "{{LIB}}"

    @Volatile
    private var cargada = false

    /** Implementada en Rust (src/android.rs). Idempotente: la segunda llamada no hace nada. */
    @JvmStatic
    external fun iniciarGuardian(dirDatos: String): Boolean

    /** Carpeta compartida con Rust: preferencias, peticiones y estado (archivos JSON pequeños). */
    fun dir(ctx: Context): File {
        val d = File(ctx.filesDir, "starseed")
        if (!d.exists()) d.mkdirs()
        return d
    }

    @Synchronized
    fun arrancarGuardian(ctx: Context): Boolean {
        return try {
            if (!cargada) {
                System.loadLibrary(LIBRERIA)
                cargada = true
            }
            iniciarGuardian(dir(ctx).absolutePath)
        } catch (t: Throwable) {
            Archivos.escribirServicio(ctx, false, "No se pudo cargar el guardián de antenas (${t.javaClass.simpleName}).")
            false
        }
    }
}

/** Archivos que se cruzan Rust y Kotlin en filesDir/starseed (contrato §2.3). */
object Archivos {
    const val PREFERENCIA = "segundo-plano.json"
    const val PETICION = "peticion.json"
    const val SERVICIO = "servicio.json"
    const val RESUMEN = "estado-antenas.json"
    const val COMPARTIR = "compartir.json"

    fun leer(ctx: Context, nombre: String): JSONObject? {
        return try {
            val f = File(PuenteNativo.dir(ctx), nombre)
            if (f.exists()) JSONObject(f.readText()) else null
        } catch (e: Exception) {
            null
        }
    }

    fun escribir(ctx: Context, nombre: String, json: JSONObject) {
        try {
            val d = PuenteNativo.dir(ctx)
            val tmp = File(d, "$nombre.tmp")
            tmp.writeText(json.toString())
            if (!tmp.renameTo(File(d, nombre))) tmp.delete()
        } catch (e: Exception) {
            // Sin disco no hay estado que contar; el servicio sigue.
        }
    }

    /** Segundo plano encendido (por defecto sí: es lo que pidió Alex). */
    fun activo(ctx: Context): Boolean = leer(ctx, PREFERENCIA)?.optBoolean("activo", true) ?: true

    /** Arrancar al encender el aparato (por defecto sí). */
    fun arranque(ctx: Context): Boolean = leer(ctx, PREFERENCIA)?.optBoolean("arranque", true) ?: true

    /** (ENC1222A) Abrir la app a la vista al encender: de fábrica sí; no si apagó el arranque. */
    fun abrirAlEncender(ctx: Context): Boolean = arranque(ctx) && (leer(ctx, PREFERENCIA)?.optBoolean("abrir", true) ?: true)

    fun resumen(ctx: Context): String {
        val t = leer(ctx, RESUMEN)?.optString("texto", "") ?: ""
        return if (t.isBlank()) "Midiendo antenas…" else t
    }

    /** Lo que la web enseña: vivo o no, por qué, y los dos permisos que cambian el resultado. */
    fun escribirServicio(ctx: Context, vivo: Boolean, motivo: String) {
        val j = JSONObject()
        j.put("vivo", vivo)
        j.put("motivo", motivo)
        j.put("desde_ms", System.currentTimeMillis())
        j.put("sdk", Build.VERSION.SDK_INT)
        try {
            val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
            j.put("bateria_exenta", pm.isIgnoringBatteryOptimizations(ctx.packageName))
        } catch (e: Exception) {
            j.put("bateria_exenta", false)
        }
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            j.put("notificaciones", nm.areNotificationsEnabled())
        } catch (e: Exception) {
            j.put("notificaciones", false)
        }
        // (PER1108A) Permisos del primer arranque: lo que el asistente enseña como «concedido».
        j.put("microfono", concedido(ctx, android.Manifest.permission.RECORD_AUDIO))
        j.put("camara", concedido(ctx, android.Manifest.permission.CAMERA))
        j.put(
            "instalar_apps",
            try {
                Build.VERSION.SDK_INT < 26 || ctx.packageManager.canRequestPackageInstalls()
            } catch (e: Exception) {
                false
            },
        )
        // (PER1111S) Accesos especiales: solo se LEEN (nada de esto los concede). Si una lectura falla,
        // el campo no se escribe y la web dice «no se puede leer» en vez de inventar un «no».
        val sdk = Build.VERSION.SDK_INT
        try {
            j.put("superposicion", sdk < 23 || android.provider.Settings.canDrawOverlays(ctx))
        } catch (e: Exception) {}
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            j.put("no_molestar", sdk >= 23 && nm.isNotificationPolicyAccessGranted)
        } catch (e: Exception) {}
        try {
            j.put("escribir_ajustes", sdk < 23 || android.provider.Settings.System.canWrite(ctx))
        } catch (e: Exception) {}
        try {
            if (sdk >= 30) j.put("todos_archivos", android.os.Environment.isExternalStorageManager())
        } catch (e: Exception) {}
        // (PRM1221C) Llamadas sobre la pantalla de bloqueo: Android 14+ lo concede la persona en Ajustes
        // («Notificaciones a pantalla completa»); antes no hace falta.
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            j.put("pantalla_completa", Build.VERSION.SDK_INT < 34 || nm.canUseFullScreenIntent())
        } catch (e: Exception) {}
        // (INT1222-V) Un nodo ya está recibiendo este Wi-Fi por Bluetooth.
        try {
            j.put("comparte_bluetooth", java.net.NetworkInterface.getByName("bt-pan")?.isUp == true)
        } catch (e: Exception) {}
        // (INT1222-W) El interruptor «Anclaje de Bluetooth», lo use alguien o no.
        AnclajeBluetooth.encendido(ctx)?.let { j.put("anclaje_bluetooth", it) }
        // (PIN1224A) Lo que deja viva la malla en segundo plano. Solo se lee; en un Android sin ese ajuste no hace falta.
        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as android.net.ConnectivityManager
            j.put("datos_segundo_plano", sdk < 24 || cm.restrictBackgroundStatus != android.net.ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED)
        } catch (e: Exception) {}
        try {
            j.put("sin_pausa", sdk < 30 || ctx.packageManager.isAutoRevokeWhitelisted)
        } catch (e: Exception) {}
        try {
            val am = ctx.getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
            j.put("alarmas", sdk < 31 || am.canScheduleExactAlarms())
        } catch (e: Exception) {}
        j.put(
            "ubicacion",
            concedido(ctx, android.Manifest.permission.ACCESS_FINE_LOCATION) ||
                concedido(ctx, android.Manifest.permission.ACCESS_COARSE_LOCATION),
        )
        escribir(ctx, SERVICIO, j)
    }

    private fun concedido(ctx: Context, permiso: String): Boolean =
        try {
            ctx.checkSelfPermission(permiso) == android.content.pm.PackageManager.PERMISSION_GRANTED
        } catch (e: Exception) {
            false
        }
}

/**
 * (INT1222-W) ¿Está encendido «Anclaje de Bluetooth»? Android no lo publica para las apps, pero deja leerlo:
 * `BluetoothPan.isTetheringOn` es API del sistema permitida por reflexión y pide «Dispositivos cercanos».
 * La respuesta llega por un servicio que se conecta aparte: al conectarse, y cada vez que el interruptor
 * cambia, se reescribe el estado para que la lista de permisos lo vea sin salir y volver a entrar.
 */
object AnclajeBluetooth {
    /** `BluetoothProfile.PAN`. */
    private const val PAN = 5
    private const val CAMBIO = "android.bluetooth.action.TETHERING_STATE_CHANGED"

    @Volatile
    private var pan: BluetoothProfile? = null
    private var preparado = false

    /** `null` = no se puede saber (sin Bluetooth, sin «Dispositivos cercanos» o aún sin respuesta). */
    fun encendido(ctx: Context): Boolean? =
        try {
            val radio = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
            when {
                radio == null -> null
                !radio.isEnabled -> false
                else -> {
                    preparar(ctx.applicationContext)
                    pan?.let { it.javaClass.getMethod("isTetheringOn").invoke(it) as? Boolean }
                }
            }
        } catch (e: Exception) {
            null
        }

    @SuppressLint("UnspecifiedRegisterReceiverFlag")
    @Synchronized
    private fun preparar(app: Context) {
        if (preparado) return
        if (Build.VERSION.SDK_INT >= 31 && app.checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT) != android.content.pm.PackageManager.PERMISSION_GRANTED) return
        val radio = (app.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter ?: return
        val escucha = object : BluetoothProfile.ServiceListener {
            override fun onServiceConnected(perfil: Int, proxy: BluetoothProfile) {
                pan = proxy
                reescribir(app)
            }

            override fun onServiceDisconnected(perfil: Int) {
                pan = null
                reescribir(app)
            }
        }
        preparado = radio.getProfileProxy(app, escucha, PAN)
        if (!preparado) return
        val alCambiar = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) = reescribir(app)
        }
        // El Bluetooth de Android no corre como «system»: sin EXPORTED su aviso no llega. No se usa nada de lo que trae.
        if (Build.VERSION.SDK_INT >= 33) app.registerReceiver(alCambiar, IntentFilter(CAMBIO), Context.RECEIVER_EXPORTED) else app.registerReceiver(alCambiar, IntentFilter(CAMBIO))
    }

    private fun reescribir(app: Context) = Archivos.escribirServicio(app, ServicioAntenas.vivo, ServicioAntenas.motivo)
}
