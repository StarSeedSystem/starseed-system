// Lo copia native/src-tauri/build.rs en el proyecto Android que genera Tauri (no editar allí). VPN1224B.
// Contrato: architecture/vpn-y-malla-1223.md.
package app.starseed.nativa

import android.app.Activity
import android.app.AppOpsManager
import android.app.Application
import android.app.PendingIntent
import android.content.ComponentName
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.net.VpnService
import android.os.Build
import android.os.Bundle
import android.os.FileObserver
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.wireguard.android.backend.BackendException
import com.wireguard.android.backend.GoBackend
import com.wireguard.android.backend.Tunnel
import com.wireguard.config.Config
import org.json.JSONObject
import java.io.File
import java.lang.ref.WeakReference
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger

/** Deja la VPN del aparato a la escucha al crearse el proceso. No enciende ni pide nada. */
class ArranqueVpnAparato : ContentProvider() {
    override fun onCreate(): Boolean {
        VpnAparatoNativa.iniciar(context?.applicationContext ?: return true)
        return true
    }

    override fun query(uri: Uri, projection: Array<String>?, selection: String?, selectionArgs: Array<String>?, sortOrder: String?): Cursor? = null

    override fun getType(uri: Uri): String? = null

    override fun insert(uri: Uri, values: ContentValues?): Uri? = null

    override fun delete(uri: Uri, selection: String?, selectionArgs: Array<String>?): Int = 0

    override fun update(uri: Uri, values: ContentValues?, selection: String?, selectionArgs: Array<String>?): Int = 0
}

/**
 * La VPN de todo el aparato con el código abierto de WireGuard dentro de la app y la VPN propia de Android.
 * Rust (vpn_aparato.rs) deja `peticion-<n>.json` en filesDir/starseed/vpn y aquí se contesta en `estado.json`.
 *   · El permiso lo da la PERSONA en el aviso de Android, la primera vez que la enciende.
 *   · La configuración lleva la clave privada: vive en noBackupFilesDir, fuera de las copias de Android, y nunca
 *     sale en `estado.json` ni en un registro.
 */
object VpnAparatoNativa : Application.ActivityLifecycleCallbacks, Tunnel {
    const val CARPETA = "vpn"
    const val PREFIJO_PETICION = "peticion-"
    const val ESTADO = "estado.json"
    const val TUNEL = "starseed-os"
    private const val CODIGO_CONSENTIR = 47151
    private const val ESPERA_AVISO_MS = 120_000L
    private const val SIN_RESPUESTA_MS = 20_000L
    /** WireGuard repite el saludo cada dos minutos si el servidor contesta. */
    private const val SALUDO_VIEJO_MS = 200_000L

    private var ctx: Context? = null
    private var dir: File? = null
    private var observador: FileObserver? = null
    private var actual: WeakReference<Activity>? = null
    private val pausas = AtomicInteger(0)
    private val reanudadas = AtomicInteger(0)
    private val principal = Handler(Looper.getMainLooper())
    /** De uno en uno: la librería no admite dos cambios a la vez. */
    private val trabajo = Executors.newSingleThreadExecutor()
    private val cerrojoEstado = Any()

    /** Carga la parte nativa (unos MB): solo cuando hace falta. */
    @Volatile private var motor: GoBackend? = null
    @Volatile private var quiere = false
    @Volatile private var encendiendo = false
    @Volatile private var desde = 0L
    @Volatile private var mantiene = false
    @Volatile private var respuestaA = 0L
    @Volatile private var errorTexto: String? = null

    override fun getName(): String = TUNEL

    override fun onStateChange(newState: Tunnel.State) {
        // Otra VPN ocupó su sitio, o la persona la quitó en Ajustes.
        if (newState == Tunnel.State.DOWN && !encendiendo) quiere = false
        trabajo.execute { publicar() }
    }

    @Synchronized
    fun iniciar(app: Context) {
        if (ctx != null) return
        ctx = app
        val d = File(File(app.filesDir, "starseed"), CARPETA)
        d.mkdirs()
        dir = d
        (app as? Application)?.registerActivityLifecycleCallbacks(this)
        // «VPN siempre activa» de Android, o el proceso que vuelve con ella encendida.
        GoBackend.setAlwaysOnCallback { encender() }
        escribirEstado()
        @Suppress("DEPRECATION")
        val o = object : FileObserver(d.absolutePath, FileObserver.CLOSE_WRITE or FileObserver.MOVED_TO) {
            override fun onEvent(event: Int, path: String?) {
                if (path != null && path.startsWith(PREFIJO_PETICION) && path.endsWith(".json")) atenderPendientes()
            }
        }
        o.startWatching()
        observador = o
        atenderPendientes()
    }

    // ─────────────────────────────── Órdenes ───────────────────────────────

    @Synchronized
    private fun atenderPendientes() {
        val archivos = dir?.listFiles { f -> f.name.startsWith(PREFIJO_PETICION) && f.name.endsWith(".json") }?.sortedBy { it.name } ?: return
        for (f in archivos) {
            val texto = try { f.readText() } catch (e: Exception) { continue }
            f.delete()
            val j = try { JSONObject(texto) } catch (e: Exception) { continue }
            val id = j.optLong("id", 0)
            when (j.optString("orden")) {
                "encender" -> { encender(); responder(id) }
                "apagar" -> { apagar(); responder(id) }
                "guardar" -> cambiar(id, j.optString("conf"))
                "quitar" -> cambiar(id, null)
                else -> responder(id)
            }
        }
    }

    private fun responder(id: Long) {
        if (id > respuestaA) respuestaA = id
        escribirEstado()
    }

    private fun publicar() {
        escribirEstado()
        val c = ctx ?: return
        if (Build.VERSION.SDK_INT >= 24) {
            try {
                TileService.requestListeningState(c, ComponentName(c, MosaicoVpnAparato::class.java))
            } catch (e: Exception) {
            }
        }
    }

    fun encender() {
        errorTexto = null
        quiere = true
        encendiendo = true
        trabajo.execute { aplicar() }
    }

    fun apagar() {
        errorTexto = null
        quiere = false
        trabajo.execute { aplicar() }
    }

    /** Pone otra configuración, o la quita. Siempre queda apagada: encenderla lo decide la persona. */
    private fun cambiar(id: Long, conf: String?) {
        quiere = false
        errorTexto = null
        trabajo.execute {
            try {
                bajar()
                val f = archivoConf()
                if (conf == null) {
                    f?.delete()
                } else if (f != null) {
                    Config.parse(conf.byteInputStream())
                    f.parentFile?.mkdirs()
                    val tmp = File(f.parentFile, ".conf.tmp")
                    tmp.writeText(conf)
                    tmp.renameTo(f)
                }
            } catch (e: Exception) {
                errorTexto = if (conf == null) "No se pudo quitar." else "La configuración no es válida para Android."
            }
            responder(id)
            publicar()
        }
    }

    // ─────────────────────────────── El túnel ───────────────────────────────

    private fun archivoConf(): File? = ctx?.let { File(File(it.noBackupFilesDir, "starseed-vpn"), "$TUNEL.conf") }

    fun puesta(): Boolean = archivoConf()?.isFile == true

    fun activa(): Boolean = quiere || arriba()

    private fun arriba(): Boolean = try { motor?.getState(this) == Tunnel.State.UP } catch (e: Exception) { false }

    private fun bajar() {
        if (arriba()) motor?.setState(this, Tunnel.State.DOWN, null)
    }

    private fun aplicar() {
        val c = ctx ?: return
        try {
            if (!quiere) return bajar()
            if (arriba()) return
            val f = archivoConf()
            if (f == null || !f.isFile) {
                quiere = false
                return
            }
            escribirEstado()
            if (!consentir(c)) {
                if (quiere) errorTexto = "Android no dio permiso para la VPN. Vuelve a encenderla y acepta su aviso."
                quiere = false
                return
            }
            val conf = f.inputStream().use { Config.parse(it) }
            mantiene = conf.peers.any { it.persistentKeepalive.isPresent }
            desde = System.currentTimeMillis()
            val m = motor ?: GoBackend(c).also { motor = it }
            m.setState(this, Tunnel.State.UP, conf)
            // La apagó mientras se encendía.
            if (!quiere) bajar()
        } catch (e: Throwable) {
            quiere = false
            errorTexto = explicar(e)
        } finally {
            encendiendo = false
            publicar()
        }
    }

    private fun explicar(e: Throwable): String =
        when ((e as? BackendException)?.reason) {
            BackendException.Reason.VPN_NOT_AUTHORIZED -> "Android no dio permiso para la VPN. Vuelve a encenderla y acepta su aviso."
            BackendException.Reason.DNS_RESOLUTION_FAILURE -> "No se encontró el servidor. Comprueba que este aparato tiene internet."
            BackendException.Reason.TUN_CREATION_ERROR -> "Android no pudo abrir la VPN. Puede que otra app la tenga como «siempre activa»."
            else -> "No se pudo encender la VPN (${e.javaClass.simpleName})."
        }

    /** Enseña el aviso de Android si aún no lo aceptó. Android solo deja una VPN a la vez: la que hubiera se apaga. */
    private fun consentir(c: Context): Boolean {
        val aviso = VpnService.prepare(c) ?: return true
        val a = actual?.get() ?: return false
        val antes = pausas.get()
        principal.post {
            try {
                a.startActivityForResult(aviso, CODIGO_CONSENTIR)
            } catch (e: Exception) {
            }
        }
        var t = 0L
        while (pausas.get() == antes && t < 3_000) { Thread.sleep(100); t += 100 }
        if (pausas.get() == antes) return VpnService.prepare(c) == null
        val vueltas = reanudadas.get()
        t = 0
        while (reanudadas.get() == vueltas && quiere && t < ESPERA_AVISO_MS) { Thread.sleep(200); t += 200 }
        Thread.sleep(300)
        return quiere && VpnService.prepare(c) == null
    }

    // ─────────────────────────────── Estado ───────────────────────────────

    /** Sin `VpnService.prepare`, que apagaría otra VPN encendida. null: este Android no lo dice. */
    fun permiso(): String? =
        try {
            val c = ctx
            val ops = c?.getSystemService(Context.APP_OPS_SERVICE) as? AppOpsManager
            if (c == null || ops == null) null
            else {
                @Suppress("DEPRECATION")
                val modo =
                    if (Build.VERSION.SDK_INT >= 29) ops.unsafeCheckOpNoThrow("android:activate_vpn", Process.myUid(), c.packageName)
                    else ops.checkOpNoThrow("android:activate_vpn", Process.myUid(), c.packageName)
                if (modo == AppOpsManager.MODE_ALLOWED) "concedido" else "no-concedido"
            }
        } catch (e: Exception) {
            null
        }

    private fun escribirEstado() {
        val d = dir ?: return
        synchronized(cerrojoEstado) {
            try {
                val j = JSONObject()
                j.put("version", 1)
                j.put("respuesta_a", respuestaA)
                j.put("disponible", Build.VERSION.SDK_INT >= 26)
                permiso()?.let { j.put("permiso", it) }
                var error = errorTexto
                val fase: String
                if (arriba()) {
                    val s = motor?.getStatistics(this)
                    val saludo = s?.peers()?.maxOfOrNull { s.peer(it)?.latestHandshakeEpochMillis() ?: 0L } ?: 0L
                    val ahora = System.currentTimeMillis()
                    val mudo = if (saludo > 0) mantiene && ahora - saludo > SALUDO_VIEJO_MS else ahora - desde > SIN_RESPUESTA_MS
                    fase = if (saludo > 0 && !mudo) "encendida" else "conectando"
                    if (mudo) error = "El servidor no contesta. Hasta que conteste o la apagues, no sale nada por fuera de la VPN."
                    j.put("recibidos", s?.totalRx() ?: 0L)
                    j.put("enviados", s?.totalTx() ?: 0L)
                    if (saludo > 0) j.put("saludo_ms", saludo)
                    j.put("automatica", try { motor?.isAlwaysOn == true } catch (e: Exception) { false })
                } else {
                    fase = when {
                        !puesta() -> "sin-poner"
                        encendiendo && quiere -> "conectando"
                        error != null -> "error"
                        else -> "apagada"
                    }
                }
                j.put("fase", fase)
                error?.let { j.put("error", it) }
                j.put("t", System.currentTimeMillis())
                val tmp = File(d, ".$ESTADO.tmp")
                tmp.writeText(j.toString())
                tmp.renameTo(File(d, ESTADO))
            } catch (e: Exception) {
            }
        }
    }

    // ─────────────────────────────── Ciclo de vida de la actividad ───────────────────────────────

    override fun onActivityResumed(activity: Activity) {
        actual = WeakReference(activity)
        reanudadas.incrementAndGet()
        escribirEstado()
    }

    override fun onActivityPaused(activity: Activity) {
        pausas.incrementAndGet()
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}

    override fun onActivityStarted(activity: Activity) {}

    override fun onActivityStopped(activity: Activity) {}

    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

    override fun onActivityDestroyed(activity: Activity) {}
}

/** El botón «VPN de StarSeed» de los ajustes rápidos de Android. Sin servidor o sin permiso, abre la app. */
class MosaicoVpnAparato : TileService() {
    override fun onStartListening() {
        val t = qsTile ?: return
        t.state = when {
            VpnAparatoNativa.activa() -> Tile.STATE_ACTIVE
            else -> Tile.STATE_INACTIVE
        }
        t.updateTile()
    }

    override fun onClick() {
        when {
            VpnAparatoNativa.activa() -> VpnAparatoNativa.apagar()
            VpnAparatoNativa.puesta() && VpnAparatoNativa.permiso() == "concedido" -> VpnAparatoNativa.encender()
            else -> abrirApp()
        }
        onStartListening()
    }

    private fun abrirApp() {
        val i = packageManager.getLaunchIntentForPackage(packageName)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) ?: return
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 0, i, PendingIntent.FLAG_IMMUTABLE))
        } else {
            @Suppress("DEPRECATION", "StartActivityAndCollapseDeprecated")
            startActivityAndCollapse(i)
        }
    }
}
