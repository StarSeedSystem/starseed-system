// Lo copia native/src-tauri/build.rs en el proyecto Android que genera Tauri (no editar allí).
// Contrato: architecture/apps-nativas-segundo-plano.md §2.3.
package app.starseed.nativa

import android.app.Activity
import android.app.Application
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import java.lang.ref.WeakReference
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.FileObserver
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager

/**
 * Servicio en primer plano tipo connectedDevice: mantiene vivo el proceso (y con él el guardián
 * de Rust) con la app cerrada. No usa dataSync para estar siempre encendido: Android 15 lo limita
 * a 6 h cada 24 h y no deja lanzarlo al encender. Sin WakeLock permanente (gasta batería): solo
 * `CompartirDespierto`, mientras comparte internet y está enchufado o alguien lo usa.
 */
class ServicioAntenas : Service() {
    companion object {
        private const val CANAL = "starseed-antenas"
        private const val ID = 4707
        private const val ACCION_DETENER = "app.starseed.nativa.DETENER"

        @Volatile
        var vivo = false
            private set

        @Volatile
        var motivo = "El servicio aún no ha arrancado."
            private set

        fun arrancar(ctx: Context) {
            if (vivo) return
            val i = Intent(ctx, ServicioAntenas::class.java)
            try {
                if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
            } catch (e: Exception) {
                motivo = "Android no dejó arrancar el servicio (${e.javaClass.simpleName})."
                Archivos.escribirServicio(ctx, false, motivo)
            }
        }

        fun parar(ctx: Context) {
            ctx.stopService(Intent(ctx, ServicioAntenas::class.java))
        }
    }

    private var multicast: WifiManager.MulticastLock? = null
    private var observador: FileObserver? = null
    private val principal = Handler(Looper.getMainLooper())

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACCION_DETENER) {
            motivo = "Detenido desde la notificación; vuelve al abrir StarSeed."
            stopForeground(Service.STOP_FOREGROUND_REMOVE)
            stopSelf()
            return START_NOT_STICKY
        }
        crearCanal()
        val aviso = notificacion(Archivos.resumen(this))
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(ID, aviso, ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
            } else {
                startForeground(ID, aviso)
            }
        } catch (e: Exception) {
            motivo = "Android no dejó el servicio en primer plano (${e.javaClass.simpleName})."
            Archivos.escribirServicio(this, false, motivo)
            stopSelf()
            return START_NOT_STICKY
        }
        vivo = true
        motivo = "Antenas activas también con la app cerrada."
        PuenteNativo.arrancarGuardian(this)
        PuertaSegundoPlano.encender(this) // PTA1110B: la puerta de internet sigue sirviendo con la pantalla apagada
        CompartirDespierto.encender(this) // INT1222-R: y con la CPU despierta mientras comparte internet
        tomarMulticast()
        vigilarResumen()
        Archivos.escribirServicio(this, true, motivo)
        return START_STICKY
    }

    override fun onDestroy() {
        vivo = false
        PuertaSegundoPlano.apagar() // PTA1110B
        CompartirDespierto.apagar() // INT1222-R
        if (motivo.startsWith("Antenas activas")) motivo = "Servicio detenido."
        try {
            multicast?.release()
        } catch (e: Exception) {
        }
        multicast = null
        observador?.stopWatching()
        observador = null
        Archivos.escribirServicio(this, false, motivo)
        super.onDestroy()
    }

    /** Android descarta el multicast entrante si nadie lo pide: sin esto no se oyen los faros. */
    private fun tomarMulticast() {
        if (multicast?.isHeld == true) return
        try {
            val wm = applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            val l = wm.createMulticastLock("starseed-faro")
            l.setReferenceCounted(false)
            l.acquire()
            multicast = l
        } catch (e: Exception) {
            motivo = "Sin permiso de multicast: los faros se envían pero no se oyen."
        }
    }

    /** Rust reescribe estado-antenas.json cuando cambia el resumen: la notificación lo sigue. */
    private fun vigilarResumen() {
        if (observador != null) return
        val dir = PuenteNativo.dir(this)
        @Suppress("DEPRECATION")
        val o = object : FileObserver(dir.absolutePath, FileObserver.CLOSE_WRITE or FileObserver.MOVED_TO) {
            override fun onEvent(event: Int, path: String?) {
                if (path == Archivos.RESUMEN) principal.post { actualizar() }
                if (path == Archivos.COMPARTIR) CompartirDespierto.revisar() // INT1222-R
            }
        }
        o.startWatching()
        observador = o
    }

    private fun actualizar() {
        if (!vivo) return
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(ID, notificacion(Archivos.resumen(this)))
        } catch (e: Exception) {
        }
    }

    private fun crearCanal() {
        if (Build.VERSION.SDK_INT < 26) return
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (nm.getNotificationChannel(CANAL) != null) return
        val c = NotificationChannel(CANAL, "Antenas StarSeed", NotificationManager.IMPORTANCE_LOW)
        c.description = "Aviso fijo mientras StarSeed mantiene tus antenas con la app cerrada."
        c.setShowBadge(false)
        nm.createNotificationChannel(c)
    }

    @Suppress("DEPRECATION")
    private fun nuevoAviso(): Notification.Builder =
        if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CANAL) else Notification.Builder(this)

    private fun notificacion(texto: String): Notification {
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val b = nuevoAviso()
            .setSmallIcon(applicationInfo.icon)
            .setContentTitle("StarSeed · antenas")
            .setContentText(texto)
            .setStyle(Notification.BigTextStyle().bigText(texto))
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setShowWhen(false)
        packageManager.getLaunchIntentForPackage(packageName)?.let {
            b.setContentIntent(PendingIntent.getActivity(this, 0, it, flags))
        }
        val detener = Intent(this, ServicioAntenas::class.java).setAction(ACCION_DETENER)
        val piDetener = PendingIntent.getService(this, 1, detener, flags)
        b.addAction(Notification.Action.Builder(null as Icon?, "Detener", piDetener).build())
        return b.build()
    }
}

/**
 * PTA1110B · Android como PUERTA con la pantalla apagada. El gestor de túneles vive en la página (WebView), y con la app atrás o
 * la pantalla apagada Android pausa los temporizadores del WebView aunque ServicioAntenas mantenga vivo el proceso: la puerta
 * dejaría de servir. Mientras el servicio de antenas esté en marcha, este latido reanuda el WebView de la actividad
 * (`onResume` + `resumeTimers`, lo mismo que hace LlamadaNativaStarSeed durante una llamada). Si no se puede, el servicio en
 * primer plano sigue sosteniendo el proceso y no pasa nada peor que antes. Sin WakeLock.
 *
 * PSP0102C · Con eso no bastaba (medido el 2027-01-02, Maggaphone y Maggaboard en la pantalla de inicio): al parar la actividad
 * el WebView queda «oculto», el motor web frena los temporizadores de la página y a los 5 min la congela: el Bluetooth nativo
 * seguía vivo y la página no contestaba. Con la actividad parada se le dice al WebView que su ventana sigue visible, y el guion
 * `MASCARA` hace que la página siga creyéndose oculta (`document.hidden`): sus latidos lentos y sus pausas se respetan, no
 * pinta nada, y al volver delante recibe su `visibilitychange`. Parar el servicio («Detener») lo deja todo como lo pone Android.
 */
object PuertaSegundoPlano : Application.ActivityLifecycleCallbacks {
    private val principal = Handler(Looper.getMainLooper())
    private var actual: WeakReference<Activity>? = null
    private var registrado = false
    @Volatile private var activo = false
    /** PSP0102C: la actividad está parada (onStop visto y todavía sin onStart). */
    private var detras = false

    /**
     * La página se cree oculta mientras `v` valga true, aunque el motor la tenga por visible. Los `requestAnimationFrame` esperan a
     * volver delante, como en una página oculta. `SI`/`NO` lo enciende y lo apaga; repetirlo no hace nada.
     */
    private const val MASCARA = "(function(si){var w=window,d=document,o=w.__ssDetras;" +
        "if(!o){if(!si)return;o=w.__ssDetras={v:false,q:new Map()};var D=Document.prototype," +
        "e=Object.getOwnPropertyDescriptor(D,'visibilityState'),h=Object.getOwnPropertyDescriptor(D,'hidden');" +
        "Object.defineProperty(d,'visibilityState',{configurable:true,get:function(){return o.v?'hidden':e.get.call(d)}});" +
        "Object.defineProperty(d,'hidden',{configurable:true,get:function(){return o.v?true:h.get.call(d)}});" +
        "w.addEventListener('visibilitychange',function(x){if(o.v&&!x.ssDetras)x.stopImmediatePropagation()},true);" +
        "var r=w.requestAnimationFrame.bind(w),c=w.cancelAnimationFrame.bind(w);" +
        "w.requestAnimationFrame=function(f){var i=r(function(t){if(o.v)o.q.set(i,f);else f(t)});return i};" +
        "w.cancelAnimationFrame=function(i){o.q.delete(i);c(i)}}" +
        "if(o.v===si)return;var a=d.visibilityState;o.v=si;" +
        "if(!si){var q=Array.from(o.q.values());o.q.clear();q.forEach(function(f){w.requestAnimationFrame(f)})}" +
        "if(d.visibilityState!==a){var x=new Event('visibilitychange',{bubbles:true});x.ssDetras=true;d.dispatchEvent(x)}})"

    private val latido = object : Runnable {
        override fun run() {
            if (!activo) return
            reanudar()
            principal.postDelayed(this, 15_000)
        }
    }

    fun encender(ctx: Context) {
        if (activo) return
        activo = true
        try {
            val app = ctx.applicationContext as? Application
            if (app != null && !registrado) {
                app.registerActivityLifecycleCallbacks(this)
                registrado = true
            }
        } catch (e: Exception) {
            // sin latido por actividad: queda el servicio en primer plano
        }
        principal.postDelayed(latido, 15_000)
    }

    fun apagar() {
        activo = false
        principal.removeCallbacks(latido)
        principal.post { if (!activo) soltar() }
    }

    /** Las pantallas propias sin página (llamada entrante, «Abrir con») pasan por delante sin quitarle el sitio a la de la página. */
    private fun sinPagina(a: Activity): Boolean = a.javaClass.name.startsWith("app.starseed.nativa.")

    private fun web(): WebView? = buscarWeb(actual?.get()?.window?.decorView)

    /** PSP0102C: la página deja de creerse oculta a la fuerza y la ventana vuelve a decir lo que Android diga. */
    private fun soltar() {
        try {
            val w = web() ?: return
            w.evaluateJavascript("$MASCARA(false)", null)
            if (detras) w.dispatchWindowVisibilityChanged(w.windowVisibility)
        } catch (e: Exception) {
            // sin WebView no hay nada que devolver
        }
    }

    private fun buscarWeb(v: View?): WebView? {
        if (v is WebView) return v
        if (v is ViewGroup) {
            for (k in 0 until v.childCount) {
                val w = buscarWeb(v.getChildAt(k))
                if (w != null) return w
            }
        }
        return null
    }

    private fun reanudar() {
        try {
            val w = web() ?: return
            w.onResume()
            w.resumeTimers()
            if (!detras) return
            // Primero la máscara (y solo con ella puesta la ventana): la página nunca ve un «visible» que no es.
            w.evaluateJavascript("$MASCARA(true)") {
                if (activo && detras) w.dispatchWindowVisibilityChanged(View.VISIBLE)
            }
        } catch (e: Exception) {
            // nada que reanudar
        }
    }

    override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {
        if (sinPagina(activity)) return
        actual = WeakReference(activity)
    }

    override fun onActivityStarted(activity: Activity) {
        if (sinPagina(activity)) return
        actual = WeakReference(activity)
        detras = false
        if (activo) soltar()
    }

    override fun onActivityResumed(activity: Activity) {
        if (sinPagina(activity)) return
        actual = WeakReference(activity)
    }

    override fun onActivityPaused(activity: Activity) {
        if (sinPagina(activity)) return
        actual = WeakReference(activity)
        if (activo) principal.postDelayed({ reanudar() }, 300)
    }

    override fun onActivityStopped(activity: Activity) {
        if (sinPagina(activity)) return
        actual = WeakReference(activity)
        detras = true
        if (activo) principal.postDelayed({ reanudar() }, 300)
    }

    override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}

    override fun onActivityDestroyed(activity: Activity) {
        if (actual?.get() === activity) actual = null
    }
}

/**
 * INT1222-R · Compartir internet con la pantalla apagada. Con el servicio y `PuertaSegundoPlano` el proceso sigue vivo, pero
 * Android duerme la CPU y la neurona deja de contestar a las demás (medido el 2026-12-22: Maggaphone, 15 min sin contestar).
 * Mientras la página diga que comparte (`compartir.json`, se renueva cada minuto) la CPU se queda despierta solo si el aparato
 * está enchufado o si alguien está usando su internet. Con batería y sin nadie, duerme como siempre. El bloqueo caduca solo:
 * si la página deja de renovarlo, a los tres minutos el aparato descansa.
 */
object CompartirDespierto {
    private const val VALE_MS = 180_000L

    /** Al enchufarlo dormido se despierta para comprobar si aún comparte, si lo último que se supo es de hoy. */
    private const val RECUERDO_MS = 24 * 3_600_000L
    private var app: Context? = null
    private var bloqueo: PowerManager.WakeLock? = null
    private val corriente = object : BroadcastReceiver() {
        override fun onReceive(c: Context?, i: Intent?) {
            revisar(recienEnchufado = i?.action == Intent.ACTION_POWER_CONNECTED)
        }
    }

    /** La regla, sin Android. `edadMs`: hace cuánto lo dijo la página. */
    fun debeVelar(activo: Boolean, usando: Boolean, enchufado: Boolean, edadMs: Long, recienEnchufado: Boolean): Boolean =
        activo && (enchufado || usando) && edadMs < (if (recienEnchufado) RECUERDO_MS else VALE_MS)

    @Synchronized
    fun encender(ctx: Context) {
        if (app != null) return
        val c = ctx.applicationContext ?: ctx
        try {
            val f = IntentFilter(Intent.ACTION_POWER_CONNECTED).apply { addAction(Intent.ACTION_POWER_DISCONNECTED) }
            if (Build.VERSION.SDK_INT >= 33) c.registerReceiver(corriente, f, Context.RECEIVER_NOT_EXPORTED) else c.registerReceiver(corriente, f)
            app = c
        } catch (e: Exception) {
            return
        }
        revisar()
    }

    @Synchronized
    fun apagar() {
        try {
            app?.unregisterReceiver(corriente)
        } catch (e: Exception) {
            // ya no estaba registrado
        }
        app = null
        soltar()
    }

    @Synchronized
    fun revisar(recienEnchufado: Boolean = false) {
        val c = app ?: return
        try {
            val j = Archivos.leer(c, Archivos.COMPARTIR)
            val edad = System.currentTimeMillis() - (j?.optLong("t", 0L) ?: 0L)
            if (!debeVelar(j?.optBoolean("activo") == true, j?.optBoolean("usando") == true, enchufado(c), edad, recienEnchufado)) {
                soltar()
                return
            }
            val b = bloqueo ?: (c.getSystemService(Context.POWER_SERVICE) as PowerManager)
                .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "starseed:compartir-internet")
                .also { it.setReferenceCounted(false); bloqueo = it }
            b.acquire(VALE_MS)
        } catch (e: Exception) {
            // sin bloqueo comparte igual, pero solo con el aparato despierto
        }
    }

    private fun enchufado(c: Context): Boolean =
        (c.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0) != 0

    private fun soltar() {
        try {
            if (bloqueo?.isHeld == true) bloqueo?.release()
        } catch (e: Exception) {
            // ya había caducado
        }
    }
}
