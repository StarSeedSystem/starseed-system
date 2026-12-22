// Lo copia native/src-tauri/build.rs en el proyecto Android que genera Tauri (no editar allí).
// Contrato: architecture/apps-nativas-segundo-plano.md §2.3.
package app.starseed.nativa

import android.app.Activity
import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.FileObserver
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import org.json.JSONObject
import java.io.File
import java.lang.ref.WeakReference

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
        RedMedida.vigilar(app)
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
 */
object RedMedida : ConnectivityManager.NetworkCallback() {
    private const val ARCHIVO = "red.json"
    private var ctx: Context? = null
    private var apuntado: Boolean? = null
    private var hayApunte = false

    fun vigilar(app: Context) {
        if (ctx != null || Build.VERSION.SDK_INT < 24) return
        ctx = app
        apuntar(null) // lo de la vez anterior ya no vale
        try {
            (app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager).registerDefaultNetworkCallback(this)
        } catch (e: Exception) {
            // Sin esta lectura la web pregunta a la persona, como hasta ahora.
        }
    }

    override fun onCapabilitiesChanged(network: Network, c: NetworkCapabilities) {
        val libre = c.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED) ||
            (Build.VERSION.SDK_INT >= 30 && c.hasCapability(NetworkCapabilities.NET_CAPABILITY_TEMPORARILY_NOT_METERED))
        apuntar(!libre)
    }

    override fun onLost(network: Network) = apuntar(null)

    @Synchronized
    private fun apuntar(medida: Boolean?) {
        if (hayApunte && medida == apuntado) return
        hayApunte = true
        apuntado = medida
        ctx?.let { Archivos.escribir(it, ARCHIVO, JSONObject().put("medida", medida ?: JSONObject.NULL)) }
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
