package app.starseed.nativa

// (AND1115K) Control entre mis neuronas, fases 2-3 · la ENTRADA y la PANTALLA de la tableta.
// Solo se declara aquí lo que declara el parche del manifiesto (`control_entrada_parche.rs`). Contrato: seams 1 y 2 de
// `control-fase23-costuras.md`. Rust (control_entrada.rs / control_pantalla.rs) YA comprobó la firma del controlador,
// la sesión y el límite de 60/s antes de pasar nada a este archivo; aquí se aplican la regla G, la pausa por un toque
// local y la ejecución.
//
//   · Nada se enciende solo: el servicio de accesibilidad lo activa la persona en Ajustes de Android; los controladores
//     los acepta la persona en un diálogo con su código; «Ver la pantalla sin preguntar en cada sesión» lo enciende la
//     persona en otro diálogo. Este archivo no concede ningún permiso ni contesta ningún diálogo del sistema.
//   · El servicio no hace nada y no guarda nada si no hay una sesión de control abierta con el indicador a la vista.
//   · Rust <-> Kotlin por archivos JSON en `filesDir/starseed/control-entrada`: `peticion-<id>.json` -> `resultado-<id>.json`.

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.app.Activity
import android.app.AlertDialog
import android.app.AppOpsManager
import android.app.Application
import android.app.KeyguardManager
import android.bluetooth.BluetoothAdapter
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Path
import android.hardware.display.DisplayManager
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.BatteryManager
import android.os.Build
import android.os.Bundle
import android.os.FileObserver
import android.os.Handler
import android.os.HandlerThread
import android.os.Looper
import android.os.PowerManager
import android.os.Process
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.Display
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.Surface
import android.view.View
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.lang.ref.WeakReference
import java.util.ArrayDeque
import java.util.concurrent.Executor

/** Todo lo que no es el servicio: archivos, diálogos, estado del aparato y las listas de la regla G. */
object ControlEntradaNativo {
    const val CARPETA = "control-entrada"
    const val PREFIJO_PETICION = "peticion-"
    const val PREFIJO_RESULTADO = "resultado-"
    const val ACEPTADOS = "aceptados.json"
    const val INTERRUPTOR_PANTALLA = "pantalla-interruptor.json"
    const val CUADRO = "cuadro.bin"
    /** Un toque local mantiene el control en pausa hasta que pasan 3 s sin otro. */
    const val PAUSA_LOCAL_MS = 3_000L

    /**
     * FSG1116 · A1 · Regla G: la MISMA decisión que `regla_g` de control_entrada_logica.rs (una prueba de Rust compara
     * las cláusulas), con la lista que build.rs genera desde control_regla_g.txt (`ReglaGLista`). Por PAQUETE y por el
     * TIPO de ventana que da Android, nunca por nombres de clase ni títulos (idioma, fabricante). Ante la duda, `true`.
     * `ventanas` = (paquete o null, ¿es de tipo aplicación?) de cada ventana a la vista.
     */
    fun reglaG(ventanas: List<Pair<String?, Boolean>>, propio: String, bloqueada: Boolean, congelada: Boolean, contrasena: Boolean): Boolean {
        if (congelada || bloqueada || contrasena || ventanas.isEmpty()) return true
        val yo = propio.lowercase()
        return ventanas.any { (paquete, actividad) ->
            val p = paquete?.lowercase()
            if (p == null) actividad // una actividad de quien no se sabe: no se toca
            else p in ReglaGLista.PROTEGIDOS || (actividad && (p == yo || p in ReglaGLista.SISTEMA))
        }
    }

    /**
     * CTL1117K · S2: el alcance. `total` (por defecto; un valor ausente o desconocido también) no niega ninguna ventana ni app: solo el aparato
     * bloqueado o un consentimiento de este control abierto (`congelada`). `protegido` es `reglaG` tal cual. La MISMA decisión que
     * `alcance_efectivo` y `regla_g_con_alcance` de control_entrada_logica.rs (una prueba de Rust compara las cláusulas).
     */
    fun alcanceEfectivo(a: String): String = if (a == "protegido") "protegido" else "total"
    fun reglaGTotal(bloqueada: Boolean, congelada: Boolean): Boolean = bloqueada || congelada
    /** FF1221D6: con una contraseña con foco, un punto dentro de un rectángulo de teclado [izq, arr, der, aba] se niega. Rust repite `toca_teclado`. */
    fun tocaTeclado(contrasena: Boolean, teclados: List<FloatArray>, puntos: List<FloatArray>): Boolean =
        contrasena && puntos.any { p -> teclados.any { t -> p[0] >= t[0] && p[0] < t[2] && p[1] >= t[1] && p[1] < t[3] } }

    /**
     * CTL1117K: ¿la cancelación de un gesto la causó NUESTRO código (y no un dedo)? Devuelve la causa o null (sin causa nuestra: es un toque
     * local y pausa). La MISMA decisión que `causa_cancelacion_propia` de control_entrada_logica.rs, cláusula a cláusula y en el mismo orden.
     */
    const val CANCELACION_INMEDIATA_MS = 25L
    const val CANCELACIONES_PROPIAS_SEGUIDAS_MAX = 2
    /** CTL1118F: con el hilo principal ocupado el aviso de Android llega tarde (medido: 48-49 ms). Hasta este tope, y con `lagPrincipalMs` ≥ `LAG_SOSPECHOSO_MS`, cuenta como `inmediata`. */
    const val CANCELACION_TARDIA_MAX_MS = 120L
    const val LAG_SOSPECHOSO_MS = 15L
    fun causaCancelacionPropia(rechazado: Boolean, obsoleta: Boolean, pedida: Boolean, msDesdeDespacho: Long, inmediatasSeguidas: Int, lagPrincipalMs: Long = 0L): String? {
        if (rechazado) return "despacho-rechazado"
        if (obsoleta) return "obsoleta"
        if (pedida) return "cortada"
        val pronto = msDesdeDespacho <= CANCELACION_INMEDIATA_MS || (msDesdeDespacho <= CANCELACION_TARDIA_MAX_MS && lagPrincipalMs >= LAG_SOSPECHOSO_MS)
        if (pronto && inmediatasSeguidas < CANCELACIONES_PROPIAS_SEGUIDAS_MAX) return "inmediata"
        return null
    }
    /** CTL1118F: ms y retraso del hilo principal de la última cancelación (diagnóstico: líneas `control-pausa entra … cancel-ms= lag-ms=`). -1 = ninguna. */
    @Volatile var cancelMs = -1L
    @Volatile var cancelLagMs = -1L
    /** CTL1117K: cuántas cancelaciones de esta sesión causó nuestro código y la causa de la última (van a `estado.json` → `fin`, `control-fondo`, `control-pulso`). */
    @Volatile var cancelPropias = 0
    @Volatile var cancelUltima = ""
    fun cancelacionPropia(causa: String) { cancelPropias++; cancelUltima = causa }

    /**
     * CTL1117A · la ÚNICA excepción de la regla G (decisión del dueño, 16-11): la tecla INICIO pasa desde una ventana
     * protegida para salir de Ajustes o de una tienda. LISTA POSITIVA (ante la duda, se niega): solo si TODAS las ventanas
     * protegidas a la vista son de la propia app o de `ReglaGLista.SALIDA`. Con un diálogo de permisos, un instalador,
     * credenciales, managedprovisioning o una actividad de systemui a la vista, se niega; igual con consentimiento
     * abierto (`congelada`), pantalla bloqueada, contraseña con foco o sin ventanas. La MISMA decisión que
     * `regla_g_deja_inicio` de control_entrada_logica.rs.
     */
    fun reglaGInicio(ventanas: List<Triple<String?, Boolean, Boolean>>, propio: String, bloqueada: Boolean, congelada: Boolean, contrasena: Boolean): Boolean {
        if (congelada || bloqueada || contrasena || ventanas.isEmpty()) return false
        val yo = propio.lowercase()
        return ventanas.all { (paquete, actividad, foco) ->
            val p = paquete?.lowercase()
            if (p == null) !actividad
            else {
                // CTL1117E: una actividad de `sistema` (systemui…) solo cuenta como diálogo si es la activa o tiene el foco.
                val protegida = p in ReglaGLista.PROTEGIDOS || (actividad && (p == yo || (foco && p in ReglaGLista.SISTEMA)))
                !protegida || p == yo || p in ReglaGLista.SALIDA
            }
        }
    }

    /**
     * CTL1117C · FALLO 2: una ventana SIN raíz (Android no dio su árbol) cuenta como la propia app solo si está PROBADO: es la
     * ventana activa y la raíz de la ventana activa es de la propia app. Sin prueba sigue siendo «una actividad de quien no se
     * sabe» y se niega. La MISMA decisión que `ventana_sin_raiz_es_propia` de control_entrada_logica.rs.
     */
    fun sinRaizEsPropia(esLaActiva: Boolean, raizDeLaActiva: String?, propio: String): Boolean =
        esLaActiva && raizDeLaActiva != null && raizDeLaActiva.equals(propio, ignoreCase = true)

    /**
     * CTL1117C · FALLO 2: la CLASE de una ventana para la traza de un Inicio negado (nunca el nombre de otras apps): `propia`,
     * `salida`, `protegida:<paquete de la lista>`, `sistema-actividad`, `otra` o `sin-raiz`. La MISMA que `clase_ventana` de Rust.
     */
    /** CTL1117E: título de una ventana del SISTEMA saneado (letras, cifras y `-`, ≤24). La MISMA que `titulo_saneado` de Rust. */
    fun tituloSaneado(t: CharSequence?): String {
        val o = StringBuilder()
        for (c in (t?.toString() ?: "")) {
            val k = if (c in 'a'..'z' || c in 'A'..'Z' || c in '0'..'9') c else '-'
            if (k == '-' && (o.isEmpty() || o.last() == '-')) continue
            o.append(k)
            if (o.length >= 24) break
        }
        while (o.isNotEmpty() && o.last() == '-') o.setLength(o.length - 1)
        return o.toString()
    }

    /** CTL1117E: lo que se añade a una ventana `sistema-actividad` en la traza (la MISMA que `extra_sistema` de Rust). */
    fun extraSistema(foco: Boolean, activa: Boolean, ancho: Int, alto: Int, titulo: CharSequence?): String =
        "foco=" + (if (foco) "si" else "no") + "/activa=" + (if (activa) "si" else "no") + "/tam=" + maxOf(ancho, 0) + "x" + maxOf(alto, 0) + "/titulo=" + tituloSaneado(titulo)

    fun claseVentana(paquete: String?, actividad: Boolean, propio: String): String {
        val p = paquete?.lowercase() ?: return "sin-raiz"
        return when {
            p == propio.lowercase() -> "propia"
            p in ReglaGLista.SALIDA -> "salida"
            p in ReglaGLista.PROTEGIDOS -> "protegida:" + p
            actividad && p in ReglaGLista.SISTEMA -> "sistema-actividad"
            else -> "otra"
        }
    }

    private lateinit var app: Context
    private lateinit var dir: File
    private val principal = Handler(Looper.getMainLooper())
    private var actividad: WeakReference<Activity>? = null
    private var observador: FileObserver? = null
    private var iniciado = false

    /**
     * FSG1116 · C1: diálogos de consentimiento de este control PEDIDOS y aún sin cerrar (interruptor, aceptar un
     * controlador, «ver sin preguntar», proyección hasta que Android contesta). Mientras haya uno, NADA remoto entra:
     * se congela en el instante de pedirlo (antes de enseñarlo) y la cola y el gesto en curso se cortan.
     */
    @Volatile var congelados = 0
    /** Hora (ms de reloj) del último trozo de gesto remoto despachado. */
    @Volatile var ultimoGestoRemoto = 0L
    /** Hasta cuándo (ms de reloj) el toque que llega es de un gesto NUESTRO y no de la persona. */
    @Volatile var gestoPropioHasta = 0L
    @Volatile var ultimoToqueLocal = 0L

    /** CTL1117F: cuánto dura, tras el último trozo, el toque que sigue siendo NUESTRO (el que llega tarde con el hilo principal ocupado). */
    const val COLA_GESTO_MS = 400L
    /**
     * CTL1118F: UN contador de cuadros para toda la sesión (accesibilidad y proyección): al cambiar de fuente la numeración no se reinicia,
     * así el cuadro nuevo siempre es «más nuevo que `desde`» para Rust y la página.
     */
    private val contadorCuadros = java.util.concurrent.atomic.AtomicInteger(0)
    fun numeroCuadro(): Int = contadorCuadros.incrementAndGet()
    /** CTL1118F: la pantalla de esta sesión está pedida (entre `pantalla-iniciar` y `pantalla-parar`), con el lado y la calidad pedidos. */
    @Volatile var pantallaPedida = false
    @Volatile var ladoPedido = 1280
    @Volatile var calidadPedida = 60
    /** CTL1118F: la fuente que escribe cuadros AHORA (la real, no la pedida): `proyeccion`, `accesibilidad` o null. */
    fun fuenteActiva(): String? = when {
        ProyeccionPantalla.capturandoAhora() -> "proyeccion"
        ServicioControlEntrada.instancia?.capturandoAhora() == true -> "accesibilidad"
        else -> null
    }
    /**
     * CTL1118F: la proyección se cortó a media sesión («Dejar de compartir», pantalla bloqueada…) pero la sesión sigue a la vista y la pantalla
     * sigue pedida: se vuelve a la accesibilidad (si la persona la dejó encendida) sin cerrar nada y sin volver a preguntar. true si arrancó.
     */
    fun volverAAccesibilidad(): Boolean {
        if (!iniciado || !pantallaPedida || !ControlNeuronasNativo.encendido() || !ControlNeuronasNativo.mostrando || ControlNeuronasNativo.sesion == null) return false
        val s = ServicioControlEntrada.instancia ?: return false
        if (!sinPreguntar() || s.capturandoAhora()) return false
        return s.iniciarCaptura(ladoPedido, calidadPedida).optBoolean("ok", false)
    }

    /** CTL1117F: hora del último cuadro que Kotlin escribió en `cuadro.bin` (0 = ninguno) y cuántos toques propios se ignoraron (diagnóstico). */
    @Volatile var ultimoCuadroMs = 0L
    @Volatile var ignorados = 0
    fun cuadroHace(): Long = if (ultimoCuadroMs == 0L) -1L else System.currentTimeMillis() - ultimoCuadroMs
    fun gestoHace(): Long = if (ultimoGestoRemoto == 0L) -1L else System.currentTimeMillis() - ultimoGestoRemoto
    fun ignorado() { ignorados++ }
    /** CTL1117F: un gesto en el aire o dedos abajo también es nuestro, sin importar cuánto tarde en llegar el eco del toque. */
    fun esGestoPropio(): Boolean = System.currentTimeMillis() < gestoPropioHasta || ServicioControlEntrada.instancia?.ocupado() == true
    fun toqueLocal() { ultimoToqueLocal = System.currentTimeMillis() }
    fun congelado(): Boolean = congelados > 0
    fun congelar() { congelados++; ServicioControlEntrada.instancia?.cortar() }
    fun descongelar() { congelados = maxOf(0, congelados - 1) }

    /** FSG1116 · C1: un toque de un aparato de entrada FÍSICO (no virtual). Los gestos inyectados no llegan así. */
    fun toqueFisico(ev: MotionEvent): Boolean {
        val d = InputDevice.getDevice(ev.deviceId) ?: return false
        return !d.isVirtual
    }

    /**
     * FSG1116 · C1: la guarda del «Sí» de un diálogo de consentimiento. Vale solo si desde que se PIDIÓ no se despachó
     * ningún gesto remoto, no hay uno en curso y el toque que lo pulsó (si lo hubo) vino de un aparato físico. Un clic
     * sin toque (TalkBack, teclado físico) vale por lo primero: con la entrada congelada nada remoto puede pulsar.
     */
    class Guarda {
        val desde = System.currentTimeMillis()
        @Volatile private var toqueVirtual = false
        fun toque(ev: MotionEvent) { toqueVirtual = !ControlEntradaNativo.toqueFisico(ev) }
        fun valida(): Boolean = !toqueVirtual && ControlEntradaNativo.ultimoGestoRemoto < desde && !ControlEntradaNativo.esGestoPropio() &&
            ServicioControlEntrada.instancia?.ocupado() != true
    }

    /**
     * FSG1116 · C1: enseña un diálogo de consentimiento con la entrada remota CONGELADA desde ya hasta que se cierre.
     * `alCerrar` corre al cerrarse (la proyección pasa allí el congelado a la pantalla de Android). Sin pantalla, se
     * descongela y no se enseña nada.
     */
    fun mostrarConsentimiento(b: AlertDialog.Builder, g: Guarda, alCerrar: (() -> Unit)? = null) {
        congelar()
        try {
            val d = b.create()
            d.setOnDismissListener { descongelar(); alCerrar?.invoke() }
            d.setOnShowListener {
                d.findViewById<View>(android.R.id.button1)?.setOnTouchListener { _, ev -> if (ev.actionMasked == MotionEvent.ACTION_DOWN) g.toque(ev); false }
            }
            d.show()
        } catch (e: Throwable) {
            descongelar()
            throw e
        }
    }

    /** FSG1116 · M2/M3: sin sesión a la vista, en pausa o con la pantalla bloqueada no queda ningún cuadro en disco. */
    fun puedePublicarCuadro(): Boolean {
        if (!ControlNeuronasNativo.mostrando || ControlNeuronasNativo.pausada) return false
        return try { !(app.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (_: Throwable) { false }
    }
    fun borrarCuadro() { if (iniciado) File(dir, CUADRO).delete() }

    fun iniciar(ctx: Context) {
        if (iniciado) return
        iniciado = true
        app = ctx.applicationContext
        dir = File(app.filesDir, "starseed/$CARPETA").apply { mkdirs() }
        // Peticiones y resultados de antes de este arranque ya no valen.
        dir.listFiles { f -> f.name.startsWith(PREFIJO_PETICION) || f.name.startsWith(PREFIJO_RESULTADO) || f.name == CUADRO }?.forEach { it.delete() }
        (app as? Application)?.registerActivityLifecycleCallbacks(object : Application.ActivityLifecycleCallbacks {
            override fun onActivityResumed(a: Activity) { actividad = WeakReference(a) }
            override fun onActivityCreated(a: Activity, b: Bundle?) { actividad = WeakReference(a) }
            override fun onActivityStarted(a: Activity) {}
            override fun onActivityPaused(a: Activity) {}
            override fun onActivityStopped(a: Activity) {}
            override fun onActivitySaveInstanceState(a: Activity, b: Bundle) {}
            override fun onActivityDestroyed(a: Activity) { if (actividad?.get() === a) actividad = null }
        })
        @Suppress("DEPRECATION")
        val o = object : FileObserver(dir.path, CLOSE_WRITE or MOVED_TO) {
            override fun onEvent(event: Int, path: String?) {
                if (path != null && path.startsWith(PREFIJO_PETICION) && path.endsWith(".json")) principal.post { atender() }
            }
        }
        o.startWatching()
        observador = o
        principal.post { atender(); comprobarInterruptor() }
    }

    // ───────────── interruptores y lista de controladores ─────────────

    private fun escribirAtomico(f: File, texto: String) {
        try {
            val tmp = File(f.parentFile, "." + f.name + ".tmp")
            tmp.writeText(texto)
            tmp.renameTo(f)
        } catch (_: Exception) { /* sin disco: Rust no ve resultado y niega (lo seguro) */ }
    }

    fun sinPreguntar(): Boolean = try {
        JSONObject(File(dir, INTERRUPTOR_PANTALLA).readText()).optBoolean("encendido", false)
    } catch (_: Exception) { false }

    private fun guardarSinPreguntar(si: Boolean) {
        escribirAtomico(File(dir, INTERRUPTOR_PANTALLA), JSONObject().put("encendido", si).put("t_ms", System.currentTimeMillis()).toString())
    }

    private fun aceptados(): JSONArray = try {
        JSONObject(File(dir, ACEPTADOS).readText()).optJSONArray("controladores") ?: JSONArray()
    } catch (_: Exception) { JSONArray() }

    /** Huella aceptable: no vacía, de 128 caracteres como máximo y sin espacios ni caracteres de control. */
    fun huellaValida(h: String): Boolean = h.isNotEmpty() && h.length <= 128 && h.none { it.isWhitespace() || it.isISOControl() }

    /** Pura: quita SOLO las entradas cuya `huella` sea igual (exacta). JSON roto o ilegible: se devuelve igual, con 0 quitados. */
    fun sinHuella(json: String, huella: String): Pair<String, Int> {
        val o = try { JSONObject(json) } catch (_: Exception) { return Pair(json, 0) }
        val previos = o.optJSONArray("controladores") ?: return Pair(json, 0)
        val lista = JSONArray()
        var quitados = 0
        for (i in 0 until previos.length()) {
            val c = previos.optJSONObject(i)
            if (c != null && c.optString("huella") == huella) quitados++ else lista.put(previos.opt(i))
        }
        if (quitados == 0) return Pair(json, 0)
        return Pair(o.put("controladores", lista).toString(), quitados)
    }

    /** Solo Kotlin escribe `aceptados.json`. Sin archivo: 0. Si no se quitó nada, no se reescribe. */
    private fun quitarControlador(huella: String): Int {
        val f = File(dir, ACEPTADOS)
        val texto = try { f.readText() } catch (_: Exception) { return 0 }
        val (nuevo, n) = sinHuella(texto, huella)
        if (n > 0) escribirAtomico(f, nuevo)
        return n
    }

    /** El interruptor de control se apagó (aquí o desde la página): se vacía la lista y se apaga lo de la pantalla. */
    fun alApagar() {
        if (!iniciado) return
        escribirAtomico(File(dir, ACEPTADOS), JSONObject().put("v", 1).put("controladores", JSONArray()).toString())
        guardarSinPreguntar(false)
        pantallaPedida = false // CTL1118F
        ServicioControlEntrada.instancia?.parar()
        ProyeccionPantalla.parar() // PENC1
    }

    /** Por si el interruptor se apagó por otro camino: cada petición y el arranque lo comprueban. */
    private fun comprobarInterruptor() {
        if (!ControlNeuronasNativo.encendido() && (aceptados().length() > 0 || sinPreguntar())) alApagar()
    }

    // ───────────── diálogos nativos (la persona decide; nada se acepta solo) ─────────────

    /**
     * CTL1117K · S2: lo que de verdad concede aceptar un controlador, según el alcance de ESTE aparato. Con `total` (el de fábrica) es TODO: ver la
     * pantalla y manejar toda la tableta, cualquier app incluida; con `protegido`, lo de siempre con las zonas protegidas fuera.
     */
    fun textoAceptar(): String =
        if (ControlNeuronasNativo.alcance == "total")
            "Aceptado, podrá VER TODA LA PANTALLA y MANEJAR TODA LA TABLETA —toques, teclas, volumen, brillo y texto— en cualquier app, también en StarSeed OS, Ajustes y las tiendas, mientras veas el punto y la notificación fija. Nunca podrá escribir en un campo de contraseña ni pulsar el teclado mientras uno tenga el foco."
        else
            "Aceptado, podrá mandar toques, teclas, volumen, brillo y texto en tus apps (no en Ajustes, tiendas, permisos ni contraseñas) mientras veas el punto y la notificación fija."

    fun textoVerPantalla(): String =
        if (ControlNeuronasNativo.alcance == "total") "podrá ver TODA la pantalla (cualquier app, también lo que escribas)."
        else "podrá ver la pantalla."

    private fun dialogoAceptar(a: Activity, spki: String, cuenta: String, nombre: String, codigo: String, huella: String) {
        val g = Guarda()
        val b = AlertDialog.Builder(a)
            .setTitle("¿Dejar que «$nombre» toque y escriba en esta tableta?")
            .setMessage(
                "Código de ese aparato: $codigo\n\nCompáralo con el que enseña ese aparato en StarSeed OS. Si no coincide, di que No.\n\n" +
                    textoAceptar() + " " +
                    "Tocar la pantalla lo pausa. La lista se vacía al apagar «Dejar que tus otras neuronas controlen esta tableta»."
            )
            .setPositiveButton("Sí, aceptar") { _, _ ->
                if (!g.valida() || !ControlNeuronasNativo.encendido()) return@setPositiveButton // FSG1116 · C1
                val lista = JSONArray()
                val previos = aceptados()
                for (i in 0 until previos.length()) {
                    val c = previos.optJSONObject(i) ?: continue
                    if (c.optString("huella") != huella) lista.put(c)
                }
                lista.put(JSONObject().put("spki", spki).put("huella", huella).put("cuenta", cuenta).put("nombre", nombre).put("t_ms", System.currentTimeMillis()))
                escribirAtomico(File(dir, ACEPTADOS), JSONObject().put("v", 1).put("controladores", lista).toString())
            }
            .setNegativeButton("No", null)
            .setCancelable(true)
        mostrarConsentimiento(b, g)
    }

    private fun dialogoPantalla(a: Activity) {
        val g = Guarda()
        val b = AlertDialog.Builder(a)
            .setTitle("¿Ver esta pantalla sin preguntar en cada sesión?")
            .setMessage(
                "Mientras otra neurona de tu cuenta, que aceptaste aquí, controle esta tableta con el aviso a la vista, " +
                    textoVerPantalla() + " Android no te lo volverá a preguntar. Los cuadros no se guardan. " +
                    "Puedes apagarlo cuando quieras (se apaga solo al apagar el control)."
            )
            .setPositiveButton("Sí, dejar ver") { _, _ -> if (g.valida() && ControlNeuronasNativo.encendido()) guardarSinPreguntar(true) } // FSG1116 · C1
            .setNegativeButton("No") { _, _ -> guardarSinPreguntar(false) }
            .setCancelable(true)
        mostrarConsentimiento(b, g)
    }

    // ───────────── peticiones de Rust ─────────────

    private fun atender() {
        comprobarInterruptor()
        val ps = dir.listFiles { f -> f.name.startsWith(PREFIJO_PETICION) && f.name.endsWith(".json") }?.sortedBy { it.name } ?: return
        for (f in ps) {
            val p = try { JSONObject(f.readText()) } catch (_: Exception) { null }
            f.delete()
            if (p == null) continue
            val id = p.optLong("id", 0L)
            val r = try { responder(p) } catch (e: Throwable) { JSONObject().put("ok", false).put("motivo", "sin-servicio").put("detalle", (e.javaClass.simpleName).take(40)) }
            if (id != 0L && r != null) escribirAtomico(File(dir, "$PREFIJO_RESULTADO$id.json"), r.toString())
        }
    }

    private fun no(motivo: String, falta: String? = null): JSONObject {
        val o = JSONObject().put("ok", false).put("motivo", motivo)
        if (falta != null) o.put("falta", JSONArray().put(falta))
        return o
    }

    private fun responder(p: JSONObject): JSONObject? {
        val srv = ServicioControlEntrada.instancia
        return when (p.optString("tipo")) {
            "capacidades" -> { ControlNeuronasNativo.leerAjustes(); JSONObject() // CTL1117K: el alcance vigente, también antes de abrir sesión
                .put("alcance", ControlNeuronasNativo.alcance)
                .put("servicio", srv != null)
                .put("captura", Build.VERSION.SDK_INT >= 30)
                .put("max_dedos", if (Build.VERSION.SDK_INT >= 24) GestureDescription.getMaxStrokeCount() else 0)
                .put("sin_preguntar", sinPreguntar() && ControlNeuronasNativo.encendido())
                .put("proyeccion", ProyeccionPantalla.concedida()) // PENC1: el «Sí» de ESTA sesión, nunca guardado
                .put("fuente_activa", ControlEntradaNativo.fuenteActiva() ?: JSONObject.NULL) // CTL1118F: la fuente que escribe cuadros ahora
                .put("escribir_ajustes", Settings.System.canWrite(app))
                .put("restringido", srv == null && ajustesRestringidos()) }
            "estado-aparato" -> estadoAparato()
            "abrir-ajuste" -> abrirAjuste(p.optString("cual"))
            "aceptar-controlador" -> {
                val a = actividad?.get()
                if (!ControlNeuronasNativo.encendido()) no("interruptor-apagado")
                else if (a == null) no("sin-pantalla")
                else if (congelado()) no("dialogo-abierto") // FSG1116 · B3: un consentimiento a la vez
                else {
                    dialogoAceptar(a, p.optString("spki"), p.optString("cuenta").take(100), p.optString("nombre", "otra neurona").take(40), p.optString("codigo"), p.optString("huella"))
                    JSONObject().put("ok", true)
                }
            }
            // PENB1: quitar un controlador de la lista aceptada. Solo QUITA (nunca añade) y no cierra la sesión activa.
            "quitar-controlador" -> {
                val h = p.optString("huella")
                if (!ControlNeuronasNativo.encendido()) no("interruptor-apagado")
                else if (!huellaValida(h)) no("huella-invalida")
                else JSONObject().put("ok", true).put("quitados", quitarControlador(h))
            }
            "entrada" -> when {
                !ControlNeuronasNativo.encendido() || !ControlNeuronasNativo.mostrando || ControlNeuronasNativo.sesion == null -> no("sesion")
                srv == null -> no("sin-servicio", "servicio-accesibilidad")
                else -> srv.ejecutar(p.optJSONObject("orden") ?: JSONObject())
            }
            "pantalla-iniciar" -> when {
                !ControlNeuronasNativo.encendido() || !ControlNeuronasNativo.mostrando || ControlNeuronasNativo.sesion == null -> no("sesion")
                // PENC1: fuente «proyeccion» = fluida; Android pregunta en CADA sesión. Sin el «Sí» de esta sesión, se lo pregunta a la persona.
                p.optString("fuente") == "proyeccion" -> if (ProyeccionPantalla.concedida()) {
                    // CTL1118F: primero arranca la fluida y, SOLO si arrancó, se para la captura por accesibilidad (sin cortar el gesto en el aire).
                    pantallaPedida = true; ladoPedido = p.optInt("lado_max", 1280); calidadPedida = p.optInt("calidad", 60)
                    val r = ProyeccionPantalla.iniciar(ladoPedido, calidadPedida)
                    if (r.optBoolean("ok", false)) srv?.pararCaptura()
                    r
                } else {
                    actividad?.get()?.let { ProyeccionPantalla.pedir(it) }
                    no("sin-consentimiento", "consentimiento-proyeccion")
                }
                srv == null -> no("sin-servicio", "servicio-accesibilidad")
                !sinPreguntar() -> no("sin-consentimiento", "consentimiento-pantalla")
                else -> {
                    pantallaPedida = true; ladoPedido = p.optInt("lado_max", 1280); calidadPedida = p.optInt("calidad", 60) // CTL1118F
                    ProyeccionPantalla.parar(); srv.iniciarCaptura(ladoPedido, calidadPedida)
                }
            }
            "pantalla-parar" -> { pantallaPedida = false; srv?.parar(); ProyeccionPantalla.parar(); null } // CTL1118F: parada pedida = no se vuelve a ninguna fuente
            // FF1221 · FFS1221-10: la puerta propia (Astraura en ESTA tableta) no pide sesión remota; sus reglas, en EntradaPropiaStarSeed.kt.
            else -> if (p.optString("tipo").startsWith("propia-")) EntradaPropia.responder(p, srv) else no("sin-servicio")
        }
    }

    /** La pantalla de Ajustes donde la persona lo arregla, o el diálogo nativo del consentimiento. NO concede nada. */
    private fun abrirAjuste(cual: String): JSONObject {
        val a = actividad?.get()
        val ctx: Context = a ?: app
        val i = when (cual) {
            "servicio-accesibilidad" -> {
                // (FAC1116) Primero la ficha del propio servicio (si el aparato la tiene); si no, la lista de Accesibilidad.
                val ficha = Intent("android.settings.ACCESSIBILITY_DETAILS_SETTINGS")
                    .putExtra("android.intent.extra.COMPONENT_NAME", app.packageName + "/app.starseed.nativa.ServicioControlEntrada")
                if (a == null) ficha.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                try {
                    ctx.startActivity(ficha)
                    return JSONObject().put("ok", true).put("ficha", true)
                } catch (_: Exception) {
                    Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
                }
            }
            "ajustes-restringidos" -> Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + app.packageName))
            "escribir-ajustes" -> Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS, Uri.parse("package:" + app.packageName))
            "consentimiento-pantalla" -> {
                if (!ControlNeuronasNativo.encendido()) return no("interruptor-apagado")
                if (a == null) return no("sin-pantalla")
                if (congelado()) return no("dialogo-abierto") // FSG1116 · B3
                dialogoPantalla(a)
                return JSONObject().put("ok", true).put("dialogo", true)
            }
            // PENC1: solo ABRE nuestro diálogo; el «Sí» de Android lo da la persona en su pantalla de consentimiento.
            "consentimiento-proyeccion" -> {
                if (!ControlNeuronasNativo.encendido()) return no("interruptor-apagado")
                if (a == null) return no("sin-pantalla")
                return ProyeccionPantalla.pedir(a)
            }
            else -> return no("ajuste-desconocido")
        }
        if (a == null) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try { ctx.startActivity(i); JSONObject().put("ok", true) } catch (_: Exception) { no("sin-pantalla-de-ajustes") }
    }

    /** En Android 13+ una app instalada fuera de la tienda tiene «ajustes restringidos»: la accesibilidad sale en gris. */
    private fun ajustesRestringidos(): Boolean = try {
        if (Build.VERSION.SDK_INT < 33) false
        else {
            val ops = app.getSystemService(AppOpsManager::class.java)
            ops.unsafeCheckOpNoThrow("android:access_restricted_settings", Process.myUid(), app.packageName) == AppOpsManager.MODE_IGNORED
        }
    } catch (_: Throwable) { false }

    // ───────────── estado del aparato ─────────────

    fun medidas(): IntArray {
        val d = (app.getSystemService(Context.DISPLAY_SERVICE) as DisplayManager).getDisplay(Display.DEFAULT_DISPLAY)
        val m = DisplayMetrics()
        @Suppress("DEPRECATION")
        d.getRealMetrics(m)
        val giro = when (d.rotation) { Surface.ROTATION_90 -> 90; Surface.ROTATION_180 -> 180; Surface.ROTATION_270 -> 270; else -> 0 }
        return intArrayOf(m.widthPixels, m.heightPixels, giro)
    }

    private fun nivelFlujo(am: AudioManager, flujo: Int): Double {
        val max = am.getStreamMaxVolume(flujo)
        return if (max <= 0) 0.0 else am.getStreamVolume(flujo).toDouble() / max
    }

    private fun estadoAparato(): JSONObject {
        val am = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val vol = JSONObject()
            .put("multimedia", nivelFlujo(am, AudioManager.STREAM_MUSIC))
            .put("llamada", nivelFlujo(am, AudioManager.STREAM_VOICE_CALL))
            .put("timbre", nivelFlujo(am, AudioManager.STREAM_RING))
            .put("alarma", nivelFlujo(am, AudioManager.STREAM_ALARM))
        val brillo = try { Settings.System.getInt(app.contentResolver, Settings.System.SCREEN_BRIGHTNESS) / 255.0 } catch (_: Exception) { 0.0 }
        val bat = app.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val nivel = bat?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val escala = bat?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val estado = bat?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val wifi = try { (app.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager).isWifiEnabled } catch (_: Throwable) { false }
        val datos = try {
            val cm = app.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            cm.getNetworkCapabilities(cm.activeNetwork)?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true
        } catch (_: Throwable) { false }
        val bt = try { BluetoothAdapter.getDefaultAdapter()?.isEnabled == true } catch (_: Throwable) { false }
        val m = medidas()
        val encendida = (app.getSystemService(Context.POWER_SERVICE) as PowerManager).isInteractive
        val bloqueada = (app.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked
        return JSONObject()
            .put("volumen", vol)
            .put("brillo", brillo)
            .put("bateria", if (nivel < 0) 0.0 else nivel.toDouble() / maxOf(1, escala))
            .put("cargando", estado == BatteryManager.BATTERY_STATUS_CHARGING || estado == BatteryManager.BATTERY_STATUS_FULL)
            .put("red", JSONObject().put("wifi", wifi).put("datos", datos).put("bluetooth", bt))
            .put("pantalla", JSONObject().put("ancho", m[0]).put("alto", m[1]).put("giro", m[2]).put("encendida", encendida).put("bloqueada", bloqueada))
    }

    // ───────────── volumen y brillo (no son «entrada a una ventana»: no pasan por la regla G) ─────────────

    fun ponerVolumen(flujo: String, nivel: Double): JSONObject {
        val am = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val s = when (flujo) {
            "multimedia" -> AudioManager.STREAM_MUSIC
            "llamada" -> AudioManager.STREAM_VOICE_CALL
            "timbre" -> AudioManager.STREAM_RING
            "alarma" -> AudioManager.STREAM_ALARM
            else -> return no("sin-servicio")
        }
        return try {
            am.setStreamVolume(s, Math.round(nivel * am.getStreamMaxVolume(s)).toInt(), 0)
            JSONObject().put("ok", true)
        } catch (_: SecurityException) { no("sin-servicio").put("detalle", "no-molestar") }
    }

    fun ponerBrillo(nivel: Double): JSONObject {
        if (!Settings.System.canWrite(app)) return no("sin-servicio", "escribir-ajustes")
        return try {
            Settings.System.putInt(app.contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL)
            Settings.System.putInt(app.contentResolver, Settings.System.SCREEN_BRIGHTNESS, Math.round(nivel * 255).toInt().coerceIn(1, 255))
            JSONObject().put("ok", true)
        } catch (_: Exception) { no("sin-servicio", "escribir-ajustes") }
    }

    fun teclaDeVolumen(cual: String) {
        val am = app.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        val dir = when (cual) { "volumen-subir" -> AudioManager.ADJUST_RAISE; "volumen-bajar" -> AudioManager.ADJUST_LOWER; else -> AudioManager.ADJUST_TOGGLE_MUTE }
        am.adjustSuggestedStreamVolume(dir, AudioManager.USE_DEFAULT_STREAM_TYPE, AudioManager.FLAG_SHOW_UI)
    }

    fun carpeta(): File = dir
    fun contexto(): Context = app

    /** FF1221 · FFS1221-10: la respuesta que llega más tarde (un plan de la puerta propia que tarda lo que tardan sus gestos). */
    fun contestar(id: Long, r: JSONObject) {
        if (iniciado && id != 0L) escribirAtomico(File(dir, "$PREFIJO_RESULTADO$id.json"), r.toString())
    }
}

@android.annotation.SuppressLint("NewApi") // lo de API 30 va tras `SDK_INT >= 30`
/** El servicio de accesibilidad. APAGADO hasta que la persona lo activa en Ajustes > Accesibilidad. */
class ServicioControlEntrada : AccessibilityService() {
    companion object {
        @Volatile var instancia: ServicioControlEntrada? = null
        private const val SUELTA_TRAS_MS = 5_000L
        /**
         * CTL1118F: Android deja una captura cada ~333 ms. Arranca en 340; un «demasiado pronto» lo sube 10 ms (tope 400) y 20 buenas seguidas lo bajan 5 ms (suelo 335).
         * Medido antes: 350 fijos = 2,9 cuadros/s. La MISMA regla que `intervalo_captura_siguiente` de control_entrada_logica.rs.
         */
        const val INTERVALO_CAPTURA_INICIAL_MS = 340L
        const val INTERVALO_CAPTURA_MIN_MS = 335L
        const val INTERVALO_CAPTURA_MAX_MS = 400L
        const val BUENAS_PARA_BAJAR = 20
        /** Tras un «demasiado pronto» se reintenta pronto: el turno no se pierde (antes, 500 ms de espera). */
        private const val REINTENTO_DEMASIADO_PRONTO_MS = 60L
        fun intervaloSiguiente(actual: Long, buenas: Int, demasiadoPronto: Boolean): Pair<Long, Int> = when {
            demasiadoPronto -> Pair(minOf(INTERVALO_CAPTURA_MAX_MS, actual + 10L), 0)
            buenas + 1 >= BUENAS_PARA_BAJAR && actual > INTERVALO_CAPTURA_MIN_MS -> Pair(maxOf(INTERVALO_CAPTURA_MIN_MS, actual - 5L), 0)
            else -> Pair(actual, buenas + 1)
        }
        /** FSG1116 · C1: cada gesto se despacha en trozos de como mucho 200 ms; la regla G se mira antes de CADA uno. */
        const val TROZO_MS = 200L
    }

    private val principal = Handler(Looper.getMainLooper())

    override fun onServiceConnected() {
        super.onServiceConnected()
        instancia = this
        try { EntradaPropia.alConectar(this) } catch (_: Throwable) { } // FF1221NR: la puerta concedida escucha desde ya
    }

    override fun onAccessibilityEvent(ev: AccessibilityEvent?) {
        if (ev == null) return
        val t = ev.eventType
        if (t != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED && t != AccessibilityEvent.TYPE_WINDOWS_CHANGED) return
        // FSG1116 · C1: cambió lo que hay delante. Una cola llenada cuando era válida se tira si ahora hay algo protegido.
        if ((actual != null || cola.isNotEmpty() || enCurso.isNotEmpty()) && ventanaProtegida()) cortar()
    }

    override fun onInterrupt() { cortar() }

    /** FF1221 · FFS1221-10: solo MIRA las teclas físicas (Esc o Atrás dos veces paran la puerta propia; cualquier tecla la pausa). */
    override fun onKeyEvent(ev: KeyEvent?): Boolean {
        if (ev != null) try { EntradaPropia.teclaFisica(ev) } catch (_: Throwable) { }
        return false // FF1221: nunca se traga una tecla
    }

    override fun onUnbind(intent: Intent?): Boolean {
        EntradaPropia.alIrseElServicio() // FF1221
        parar()
        instancia = null
        return super.onUnbind(intent)
    }

    override fun onDestroy() {
        EntradaPropia.alIrseElServicio() // FF1221
        parar()
        instancia = null
        super.onDestroy()
    }

    /** Fin de sesión o servicio que se va: suelta los dedos (también el gesto en curso, FSG1116 · M6) y para la captura. */
    fun parar() {
        capturando = false
        ControlEntradaNativo.borrarCuadro()
        cortar()
    }

    // ───────────── regla G (FSG1116: se decide al DESPACHAR, con todas las ventanas a la vista) ─────────────

    private fun ventanaProtegida(): Boolean {
        // FF1221 · FFS1221-10: mientras actúa la puerta propia, SIEMPRE la regla G de «protegido» (el alcance remoto no cuenta).
        if (EntradaPropia.activa && !ControlNeuronasNativo.mostrando) return EntradaPropia.protegida(this)
        val bloqueada = try { (getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (_: Throwable) { true }
        // CTL1117K · S2: con `total` ninguna ventana ni app se niega (ni StarSeed OS, ni Ajustes, ni una contraseña): solo bloqueado o un consentimiento abierto.
        if (ControlNeuronasNativo.alcance == "total") return ControlEntradaNativo.reglaGTotal(bloqueada, ControlEntradaNativo.congelado())
        val vs = ArrayList<Pair<String?, Boolean>>()
        try {
            for (w in windows ?: emptyList<AccessibilityWindowInfo>()) {
                if (w.type == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY) continue
                val p = try { w.root?.packageName?.toString() } catch (_: Throwable) { null }
                vs.add(Pair(p, w.type == AccessibilityWindowInfo.TYPE_APPLICATION))
            }
        } catch (_: Throwable) { vs.clear() }
        if (vs.isEmpty()) rootInActiveWindow?.packageName?.toString()?.let { vs.add(Pair(it, true)) }
        // M2: con el foco en un campo de contraseña tampoco se toca el teclado en pantalla.
        val contrasena = try { rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.isPassword == true } catch (_: Throwable) { true }
        return ControlEntradaNativo.reglaG(vs, packageName, bloqueada, ControlEntradaNativo.congelado(), contrasena)
    }

    /**
     * FF1221D6: ¿algún punto de esta orden cae dentro de una ventana de teclado (TYPE_INPUT_METHOD) mientras un campo de contraseña tiene
     * el foco? Vale para todos los alcances (en `protegido` la regla G ya niega antes). Ante la duda (no se pueden leer las ventanas), se niega.
     */
    private fun tocaTecladoDeContrasena(o: Orden): Boolean {
        // FF1221NR: sin ventana activa legible no se sabe: se supone contraseña (y se mira si toca el teclado).
        val contrasena = try { val raiz = rootInActiveWindow; if (raiz == null) true else raiz.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.isPassword == true } catch (_: Throwable) { true }
        if (!contrasena) return false
        val teclados = ArrayList<FloatArray>()
        try {
            for (w in windows ?: emptyList<AccessibilityWindowInfo>()) {
                if (w.type != AccessibilityWindowInfo.TYPE_INPUT_METHOD) continue
                val r = android.graphics.Rect(); w.getBoundsInScreen(r)
                teclados.add(floatArrayOf(r.left.toFloat(), r.top.toFloat(), r.right.toFloat(), r.bottom.toFloat()))
            }
        } catch (_: Throwable) { return true }
        val puntos = ArrayList<FloatArray>()
        for (d in o.dedos) for (i in d.xs.indices) puntos.add(floatArrayOf(d.xs[i], d.ys[i]))
        return ControlEntradaNativo.tocaTeclado(contrasena, teclados, puntos)
    }

    /** CTL1117C · FALLO 2: por qué se negó el último Inicio (clases de ventana y marcas; ver `traza_inicio_negado` de Rust). */
    @Volatile private var trazaInicio = ""

    /**
     * CTL1117A: ¿deja pasar la tecla Inicio la situación de ahora? (las mismas entradas que la regla G, mirada aparte).
     * CTL1117C: una ventana sin raíz se cuenta como la propia solo si está probado (`sinRaizEsPropia`); y si se niega, deja en
     * `trazaInicio` POR QUÉ (la clase de cada ventana a la vista, su tipo y si es la activa, y las marcas), sin nombrar otras apps.
     */
    private fun inicioDesdeProtegida(): Boolean {
        val bloqueada = try { (getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (_: Throwable) { true }
        val vs = ArrayList<Triple<String?, Boolean, Boolean>>()
        val clases = ArrayList<String>()
        val raizActiva = try { rootInActiveWindow?.packageName?.toString() } catch (_: Throwable) { null }
        try {
            for (w in windows ?: emptyList<AccessibilityWindowInfo>()) {
                if (w.type == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY) continue
                val raiz = try { w.root?.packageName?.toString() } catch (_: Throwable) { null }
                val p = raiz ?: (if (ControlEntradaNativo.sinRaizEsPropia(w.isActive, raizActiva, packageName)) packageName else null)
                val actividad = w.type == AccessibilityWindowInfo.TYPE_APPLICATION
                val foco = w.isActive || w.isFocused // CTL1117E
                vs.add(Triple(p, actividad, foco))
                val tipo = when (w.type) {
                    AccessibilityWindowInfo.TYPE_APPLICATION -> "app"
                    AccessibilityWindowInfo.TYPE_SYSTEM -> "sistema"
                    AccessibilityWindowInfo.TYPE_INPUT_METHOD -> "teclado"
                    else -> "otro"
                }
                val clase = ControlEntradaNativo.claseVentana(p, actividad, packageName)
                // CTL1117E: solo las `sistema-actividad` llevan foco/activa/tamaño/título (para identificarlas); las demás clases, nada.
                val extra = if (clase == "sistema-actividad") {
                    val r = android.graphics.Rect()
                    try { w.getBoundsInScreen(r) } catch (_: Throwable) { }
                    "/" + ControlEntradaNativo.extraSistema(w.isFocused, w.isActive, r.width(), r.height(), try { w.title } catch (_: Throwable) { null })
                } else ""
                clases.add(clase + "/" + tipo + (if (w.isActive) "/activa" else "") + (if (raiz == null && p != null) "/raiz-probada" else "") + extra)
            }
        } catch (_: Throwable) { vs.clear(); clases.clear() }
        if (vs.isEmpty()) rootInActiveWindow?.packageName?.toString()?.let { vs.add(Triple(it, true, true)); clases.add(ControlEntradaNativo.claseVentana(it, true, packageName) + "/app/activa/respaldo") }
        val contrasena = try { rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.isPassword == true } catch (_: Throwable) { true }
        val congelada = ControlEntradaNativo.congelado()
        val pasa = ControlEntradaNativo.reglaGInicio(vs, packageName, bloqueada, congelada, contrasena)
        run {
            val marcas = ArrayList<String>()
            if (bloqueada) marcas.add("bloqueada")
            if (congelada) marcas.add("congelada")
            if (contrasena) marcas.add("contrasena")
            if (vs.isEmpty()) marcas.add("sin-ventanas")
            trazaInicio = "ventanas=" + (if (clases.isEmpty()) "ninguna" else clases.joinToString(",")) + " marcas=" + (if (marcas.isEmpty()) "ninguna" else marcas.joinToString(","))
        }
        return pasa
    }

    private fun rechazo(m: String): JSONObject = JSONObject().put("ok", false).put("motivo", m)

    /** Una orden ya verificada por Rust. Corre en el hilo principal. */
    fun ejecutar(orden: JSONObject): JSONObject {
        val nombre = orden.optString("nombre")
        val args = orden.optJSONObject("args") ?: JSONObject()
        if (!ControlNeuronasNativo.mostrando) return rechazo("sesion")
        // Pausa por un toque local: la que sigue pulsada (fase 1) y los 3 s sin tocar (seam, regla 5).
        if (ControlNeuronasNativo.pausada || System.currentTimeMillis() - ControlEntradaNativo.ultimoToqueLocal < ControlEntradaNativo.PAUSA_LOCAL_MS) return rechazo("pausa-local")
        return when (nombre) {
            "volumen" -> ControlEntradaNativo.ponerVolumen(args.optString("flujo"), args.optDouble("nivel", 0.0).coerceIn(0.0, 1.0))
            "brillo" -> ControlEntradaNativo.ponerBrillo(args.optDouble("nivel", 0.0).coerceIn(0.0, 1.0))
            // La regla G se mira aquí (para decirlo pronto) y OTRA VEZ antes de despachar cada trozo (`bombear`).
            "gesto", "tecla", "texto" -> if (ventanaProtegida()) {
                // CTL1117A: SOLO la tecla Inicio pasa desde una ventana protegida (con su traza propia); todo lo demás sigue negado.
                if (nombre == "tecla" && args.optString("cual") == "inicio" && inicioDesdeProtegida()) {
                    tecla("inicio").also { if (it.optBoolean("ok", false)) it.put("detalle", "inicio-desde-protegida " + trazaInicio) }
                } else rechazo("regla-g").also { if (nombre == "tecla" && args.optString("cual") == "inicio") it.put("detalle", "inicio-negado " + trazaInicio) } // CTL1117C · FALLO 2
            } else when (nombre) {
                "gesto" -> gesto(args)
                "tecla" -> tecla(args.optString("cual"))
                else -> texto(args.optString("texto"))
            }
            else -> rechazo("sin-servicio")
        }
    }

    // ───────────── teclas y texto ─────────────

    private fun tecla(cual: String): JSONObject {
        val ok = when (cual) {
            "atras" -> performGlobalAction(GLOBAL_ACTION_BACK)
            "inicio" -> performGlobalAction(GLOBAL_ACTION_HOME)
            "recientes" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
            "notificaciones" -> performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)
            "ajustes-rapidos" -> performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS)
            "bloquear" -> Build.VERSION.SDK_INT >= 28 && performGlobalAction(GLOBAL_ACTION_LOCK_SCREEN)
            "captura" -> Build.VERSION.SDK_INT >= 28 && performGlobalAction(GLOBAL_ACTION_TAKE_SCREENSHOT)
            "menu-energia" -> performGlobalAction(GLOBAL_ACTION_POWER_DIALOG)
            "volumen-subir", "volumen-bajar", "silencio" -> { ControlEntradaNativo.teclaDeVolumen(cual); true }
            else -> false
        }
        return if (ok) JSONObject().put("ok", true) else rechazo("sin-servicio").put("detalle", "tecla-no-aplicada")
    }

    private fun texto(t: String): JSONObject {
        val raiz = rootInActiveWindow ?: return rechazo("sin-servicio").put("detalle", "sin-ventana")
        val foco = raiz.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)
        // FF1221D6 (decisión del dueño, 21-12): nunca texto en un campo de contraseña, con CUALQUIER alcance (antes, CTL1117K lo dejaba en `total`).
        if (foco != null && foco.isPassword) return rechazo("regla-g").put("detalle", "contrasena")
        if (foco == null || !foco.isEditable) return rechazo("sin-servicio").put("detalle", "sin-campo")
        val previo = if (foco.isShowingHintText) "" else (foco.text?.toString() ?: "")
        val nuevo = StringBuilder(previo)
        var escritos = 0
        for (ch in t) {
            if (ch == '\b') {
                if (nuevo.isNotEmpty()) {
                    val s = nuevo.toString()
                    val cp = s.codePointCount(0, s.length)
                    if (cp > 0) nuevo.setLength(s.offsetByCodePoints(0, cp - 1))
                }
            } else if (ch != '\u001b') {
                nuevo.append(ch)
                escritos++
            }
        }
        val a = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, nuevo.toString()) }
        if (!foco.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, a)) return rechazo("sin-servicio").put("detalle", "texto-no-aplicado")
        // CTL1117H: la marca dice QUE se escribió y cuántos caracteres, nunca el texto (podría ser privado); junto al campo, o arriba en el centro.
        if (escritos > 0) try { val r = android.graphics.Rect(); foco.getBoundsInScreen(r); ControlToques.marca(this, "⌨ escribió $escritos caracteres", r.centerX().toFloat(), r.top.toFloat()) } catch (_: Throwable) {}
        return JSONObject().put("ok", true)
    }

    // ───────────── gestos (varios dedos a la vez; `sigue` continúa los trazos con la orden siguiente) ─────────────
    // FSG1116 · C1: una orden de gesto se despacha en TROZOS de ≤ 200 ms encadenados con `continueStroke`; antes de
    // cada trozo (el primero y cada continuación) se mira la regla G. Si sale protegida, o se congela, o «Terminar»,
    // no se despacha nada nuevo: los dedos que sigan abajo se levantan donde están (su flujo táctil es de la ventana
    // que recibió el DOWN, no de la protegida) y la cola se tira.

    /** Un dedo de la orden: puntos en píxeles con su hora desde el inicio de la orden (ms). */
    private class Dedo(val id: Int, val xs: FloatArray, val ys: FloatArray, val ts: LongArray, val fin: Long, val sigue: Boolean) {
        fun en(t: Long): FloatArray {
            if (t <= ts[0]) return floatArrayOf(xs[0], ys[0])
            for (i in 1 until ts.size) if (t <= ts[i]) {
                val k = if (ts[i] == ts[i - 1]) 1f else (t - ts[i - 1]).toFloat() / (ts[i] - ts[i - 1])
                return floatArrayOf(xs[i - 1] + (xs[i] - xs[i - 1]) * k, ys[i - 1] + (ys[i] - ys[i - 1]) * k)
            }
            return floatArrayOf(xs.last(), ys.last())
        }
    }
    private class Orden(val dedos: List<Dedo>, val total: Long)

    private val cola = ArrayDeque<JSONObject>()
    private var actual: Orden? = null
    private var trozo = 0
    private var despachando = false
    private var cortarPendiente = false
    private val enCurso = HashMap<Int, GestureDescription.StrokeDescription>()
    private val ultimoPunto = HashMap<Int, FloatArray>()
    private val soltar = Runnable { soltarTodo() }

    // CTL1117K · cada despacho lleva un número; el aviso de uno que ya no es el último es «obsoleto». `cancelPedida` = nuestro código cortó o soltó el gesto
    // en el aire a propósito (cortar, soltarTodo, pausa, regla G, consentimiento). `inmediatasSeguidas` = cancelaciones «inmediatas» perdonadas sin un trozo completado.
    private var idDespacho = 0L
    private var despachoMs = 0L
    private var cancelPedida = false
    private var inmediatasSeguidas = 0
    /** CTL1118F: lo que tardó el hilo principal en ejecutar un marcador puesto al despachar (si estaba ocupado, el aviso de Android llega tarde). */
    @Volatile private var lagPrincipalMs = 0L

    /** ¿Hay un gesto remoto en el aire o dedos abajo? (la guarda del «Sí» lo mira). */
    fun ocupado(): Boolean = despachando || enCurso.isNotEmpty()

    /** FF1221 · FFS1221-10: la puerta propia encola por aquí y espera a que acabe; cada corte o cancelación se cuenta para saber que no se hizo. */
    @Volatile var cortes = 0
    @Volatile var cancelados = 0
    fun enCola(): Boolean = despachando || actual != null || cola.isNotEmpty() || enCurso.isNotEmpty()
    fun gestoPropio(args: JSONObject): JSONObject = gesto(args)

    private fun gesto(args: JSONObject): JSONObject {
        if (cola.size >= 16) return rechazo("limite")
        cola.add(args)
        bombear()
        return JSONObject().put("ok", true)
    }

    /** FSG1116 · C1/M6: tira la cola y el gesto a medias y levanta los dedos que sigan abajo. */
    fun cortar() {
        cortes++ // FF1221
        cola.clear()
        actual = null
        if (despachando) { cortarPendiente = true; cancelPedida = true; return }
        soltarTodo()
    }

    private fun preparar(args: JSONObject): Orden? {
        val m = ControlEntradaNativo.medidas()
        val w = (m[0] - 1).toFloat()
        val h = (m[1] - 1).toFloat()
        val dedos = args.optJSONArray("dedos") ?: return null
        val sigue = args.optBoolean("sigue", false)
        val maxMs = if (Build.VERSION.SDK_INT >= 24) GestureDescription.getMaxGestureDuration() else 60_000L
        val lista = ArrayList<Dedo>()
        for (i in 0 until dedos.length()) {
            val d = dedos.getJSONObject(i)
            val id = d.optInt("id")
            val pts = d.optJSONArray("puntos") ?: continue
            if (pts.length() == 0) continue
            val sigueDeAntes = enCurso.containsKey(id)
            val xs = ArrayList<Float>(); val ys = ArrayList<Float>(); val ts = ArrayList<Long>()
            var t = 0L
            if (sigueDeAntes) { val u = ultimoPunto[id] ?: floatArrayOf(0f, 0f); xs.add(u[0]); ys.add(u[1]); ts.add(0L) }
            for (k in 0 until pts.length()) {
                val q = pts.getJSONArray(k)
                // UNI1115M · dt = ms desde el punto anterior de ESE dedo (el primero de un dedo nuevo, 0)
                if (k > 0 || sigueDeAntes) t += q.optLong(2, 0).coerceAtLeast(0)
                xs.add((q.getDouble(0).toFloat() * w).coerceIn(0f, w))
                ys.add((q.getDouble(1).toFloat() * h).coerceIn(0f, h))
                ts.add(t.coerceAtMost(maxMs))
            }
            val seMovio = xs.size > 1 && xs.indices.any { idx -> kotlin.math.hypot((xs[idx] - xs[0]).toDouble(), (ys[idx] - ys[0]).toDouble()) > 1.0 }
            var fin = t
            if (sigueDeAntes && fin == 0L) fin = 1
            if (!sigueDeAntes && pts.length() == 1) fin = 50 // un toque
            if (seMovio) {
                val minMovMs = if (sigueDeAntes) 16L else 40L
                if (fin < minMovMs) fin = minMovMs
            }
            fin = fin.coerceIn(1L, maxMs)
            lista.add(Dedo(id, xs.toFloatArray(), ys.toFloatArray(), ts.toLongArray(), fin, sigue))
        }
        if (lista.isEmpty()) return null
        return Orden(lista, lista.maxOf { it.fin })
    }

    private fun bombear() {
        if (despachando) return
        // Una pausa local tira lo encolado. FF1221 · FFS1221-10: con la puerta propia, su pausa (3 s tras un toque o una tecla) y su parada.
        if (if (EntradaPropia.activa && !ControlNeuronasNativo.mostrando) EntradaPropia.enPausa() else (ControlNeuronasNativo.pausada || !ControlNeuronasNativo.mostrando)) { cortar(); return }
        while (actual == null) {
            val args = cola.poll() ?: return
            actual = preparar(args)
            trozo = 0
        }
        // C1: la regla G y el congelado se deciden AQUÍ, antes de despachar CADA trozo, no al encolar.
        if (ventanaProtegida()) { cortar(); return }
        // FF1221D6: con `total` también, ningún dedo remoto cae sobre el teclado en pantalla mientras una contraseña tiene el foco.
        if (tocaTecladoDeContrasena(actual!!)) { cortar(); return }
        despacharTrozo(actual!!)
    }

    private fun despacharTrozo(o: Orden) {
        val a = trozo * TROZO_MS
        val b = a + TROZO_MS
        val g = GestureDescription.Builder()
        var hay = false
        // Los dedos de antes que esta orden no nombra: se sueltan donde estaban (en su primer trozo).
        if (trozo == 0) for ((id, s) in enCurso) if (o.dedos.none { it.id == id }) {
            val u = ultimoPunto[id] ?: floatArrayOf(0f, 0f)
            g.addStroke(s.continueStroke(Path().apply { moveTo(u[0], u[1]) }, 0, 1, false)); hay = true
        }
        val nuevos = HashMap<Int, GestureDescription.StrokeDescription>()
        val puntos = HashMap<Int, FloatArray>()
        var durMax = 1L
        for (d in o.dedos) {
            if (!d.sigue && a >= d.fin) continue // ya se levantó en un trozo anterior
            val hasta = if (d.sigue) minOf(b, o.total) else minOf(b, d.fin)
            val p = Path()
            val ini = d.en(a)
            p.moveTo(ini[0], ini[1])
            for (i in d.ts.indices) if (d.ts[i] > a && d.ts[i] < hasta) p.lineTo(d.xs[i], d.ys[i])
            val fin = d.en(hasta)
            p.lineTo(fin[0], fin[1])
            val dur = (hasta - a).coerceAtLeast(1L)
            val continua = d.sigue || hasta < d.fin
            val prev = enCurso[d.id]
            val s = if (prev != null) prev.continueStroke(p, 0, dur, continua) else GestureDescription.StrokeDescription(p, 0, dur, continua)
            g.addStroke(s); hay = true
            if (continua) { nuevos[d.id] = s; puntos[d.id] = fin }
            if (dur > durMax) durMax = dur
        }
        val ultimo = b >= o.total
        if (!hay) { terminado(nuevos, puntos, ultimo); return }
        despachando = true
        val mio = ++idDespacho // CTL1117K
        cancelPedida = false
        val ahora = System.currentTimeMillis()
        despachoMs = ahora
        lagPrincipalMs = 0L
        principal.post { if (mio == idDespacho) lagPrincipalMs = System.currentTimeMillis() - ahora } // CTL1118F: el marcador corre antes que el aviso de Android (misma cola)
        ControlEntradaNativo.ultimoGestoRemoto = ahora
        ControlEntradaNativo.gestoPropioHasta = ahora + durMax + ControlEntradaNativo.COLA_GESTO_MS // M1: el toque que se oye es nuestro, y no más (CTL1117F: con cola)
        val ok = try {
            dispatchGesture(g.build(), object : GestureResultCallback() {
                override fun onCompleted(x: GestureDescription?) { if (mio == idDespacho) { inmediatasSeguidas = 0; terminado(nuevos, puntos, ultimo) } }
                // M1: Android cancela un gesto inyectado cuando la persona toca la pantalla: eso es un toque local… salvo que lo haya causado nuestro
                // código (CTL1117K: un despacho rechazado, uno que ya no es el último, un corte nuestro o un rechazo inmediato de Android).
                override fun onCancelled(x: GestureDescription?) { cancelado(mio, false) }
            }, principal)
        } catch (_: Exception) { false }
        if (!ok) cancelado(mio, true)
        // CTL1117H: la onda del controlador donde empieza (y la estela hasta donde acaba) cada dedo; solo en el primer trozo de la orden.
        else if (trozo == 0) try { for (d in o.dedos) { val i0 = d.en(0L); val i1 = d.en(minOf(d.fin, o.total)); ControlToques.toque(this, i0[0], i0[1], i1[0], i1[1]) } } catch (_: Throwable) {}
    }

    private fun terminado(nuevos: HashMap<Int, GestureDescription.StrokeDescription>, puntos: HashMap<Int, FloatArray>, ultimo: Boolean) {
        despachando = false
        enCurso.clear(); enCurso.putAll(nuevos)
        ultimoPunto.clear(); ultimoPunto.putAll(puntos)
        ControlEntradaNativo.gestoPropioHasta = System.currentTimeMillis() + ControlEntradaNativo.COLA_GESTO_MS
        principal.removeCallbacks(soltar)
        if (cortarPendiente) { cortarPendiente = false; cola.clear(); actual = null; soltarTodo(); return }
        if (ultimo) { actual = null; trozo = 0 } else trozo++
        if (enCurso.isNotEmpty()) principal.postDelayed(soltar, SUELTA_TRAS_MS) // dedos olvidados abajo: se sueltan solos
        bombear()
    }

    /**
     * CTL1117K: Android avisa de una cancelación (o el despacho falló). Si la causó nuestro código (`causaCancelacionPropia`) NO es un dedo: no se
     * pausa, se cuenta, se descarta limpio ese trozo (Android ya levantó los dedos al cancelar) y la cola sigue. Sin causa nuestra, es un toque local
     * (como antes). El dedo de verdad sigue pausando de inmediato por la ventana que oye ACTION_OUTSIDE.
     */
    private fun cancelado(mio: Long, rechazado: Boolean) {
        val obsoleta = mio != idDespacho
        if (!obsoleta) cancelados++ // FF1221: la puerta propia sabe que su gesto no se completó
        val ms = System.currentTimeMillis() - despachoMs
        val causa = ControlEntradaNativo.causaCancelacionPropia(rechazado, obsoleta, cancelPedida, ms, inmediatasSeguidas, lagPrincipalMs)
        if (!obsoleta) { ControlEntradaNativo.cancelMs = ms; ControlEntradaNativo.cancelLagMs = lagPrincipalMs } // CTL1118F: la medida de cada decisión (línea `control-pausa`)
        if (causa != null) {
            ControlEntradaNativo.cancelacionPropia(causa)
            if (causa == "inmediata") inmediatasSeguidas++
            if (obsoleta) return // el aviso es de un despacho viejo: lo que está en el aire es de otro, no se toca
            despachando = false
            cortarPendiente = false
            cancelPedida = false
            enCurso.clear(); ultimoPunto.clear()
            actual = null
            principal.removeCallbacks(soltar)
            bombear() // la cola sigue (si la tiró un corte nuestro, está vacía; si hay pausa, bombear la tira)
            return
        }
        despachando = false
        cortarPendiente = false
        enCurso.clear(); ultimoPunto.clear()
        cola.clear(); actual = null
        principal.removeCallbacks(soltar)
        ControlEntradaNativo.toqueLocal()
        ControlNeuronasNativo.motivoPausa = "gesto-cancelado" // CTL1117F
        ControlNeuronasNativo.pausarLocal?.invoke() // FSG1116 · M1
    }

    /** Levanta los dedos que sigan abajo (sin una orden nueva en 5 s, al cortar, al terminar la sesión o al irse el servicio). */
    private fun soltarTodo() {
        principal.removeCallbacks(soltar)
        if (despachando) { cortarPendiente = true; cancelPedida = true; return }
        if (enCurso.isEmpty()) { ultimoPunto.clear(); return }
        val b = GestureDescription.Builder()
        for ((id, s) in enCurso) {
            val u = ultimoPunto[id] ?: floatArrayOf(0f, 0f)
            b.addStroke(s.continueStroke(Path().apply { moveTo(u[0], u[1]) }, 0, 1, false))
        }
        enCurso.clear()
        ultimoPunto.clear()
        despachando = true
        val mio = ++idDespacho // CTL1117K
        cancelPedida = false
        despachoMs = System.currentTimeMillis()
        // Al acabar (o cancelarse) la suelta, si mientras tanto llegó algo a la cola, sigue: antes quedaba parada hasta la orden siguiente.
        val alAcabar: () -> Unit = { if (mio == idDespacho) { despachando = false; if (cola.isNotEmpty() || actual != null) bombear() } }
        try { dispatchGesture(b.build(), object : GestureResultCallback() {
            override fun onCompleted(g: GestureDescription?) { alAcabar() }
            override fun onCancelled(g: GestureDescription?) { alAcabar() }
        }, principal) } catch (_: Exception) { despachando = false }
    }

    // ───────────── pantalla por capturas de accesibilidad (API 30+, como mucho ~3 por segundo) ─────────────

    @Volatile private var capturando = false
    private var lado = 1280
    private var calidad = 60
    private var hilo: HandlerThread? = null
    private var trabajo: Handler? = null
    private var ejecutor: Executor? = null

    private fun escalado(ancho: Int, alto: Int): IntArray {
        // La MISMA cuenta que `escalar` de control_entrada_logica.rs: lado mayor = lado_max, sin ampliar, lados pares >= 2.
        val tope = lado.coerceIn(160, 2048)
        val k = if (maxOf(ancho, alto) <= tope) 1.0 else tope.toDouble() / maxOf(ancho, alto)
        fun par(v: Int) = maxOf(2, Math.round(v * k).toInt() and 1.inv())
        return intArrayOf(par(ancho), par(alto))
    }

    fun iniciarCaptura(ladoMax: Int, calidadJpeg: Int): JSONObject {
        if (Build.VERSION.SDK_INT < 30) return rechazo("sin-servicio").put("detalle", "android-anterior-a-11")
        lado = ladoMax
        calidad = calidadJpeg.coerceIn(20, 95)
        // CTL1118F: la numeración es única de la sesión (`numeroCuadro`): no se reinicia aquí, así un cambio de fuente no confunde a quien pide «lo más nuevo que `desde`».
        File(ControlEntradaNativo.carpeta(), ControlEntradaNativo.CUADRO).delete()
        if (hilo == null) {
            hilo = HandlerThread("starseed-cuadros").also { it.start() }
            trabajo = Handler(hilo!!.looper)
            ejecutor = Executor { r -> trabajo?.post(r) }
        }
        val m = ControlEntradaNativo.medidas()
        val e = escalado(m[0], m[1])
        if (!capturando) {
            capturando = true
            intervalo = INTERVALO_CAPTURA_INICIAL_MS
            buenasSeguidas = 0
            trabajo?.post { capturar() }
        }
        return JSONObject().put("ok", true).put("fuente", "accesibilidad").put("ancho", e[0]).put("alto", e[1]).put("giro", m[2])
    }

    /** CTL1118F: intervalo vigente entre capturas y cuántas buenas van seguidas; `demasiadoPronto` cuenta los avisos del sistema (diagnóstico). */
    private var intervalo = INTERVALO_CAPTURA_INICIAL_MS
    private var buenasSeguidas = 0
    @Volatile var demasiadoPronto = 0

    fun capturandoAhora(): Boolean = capturando
    /** CTL1118F: para SOLO la captura (la fluida ya escribe cuadros); no corta el gesto en el aire ni borra el cuadro que acaba de dejar la proyección. */
    fun pararCaptura() { capturando = false }

    private fun siguiente(desde: Long, espera: Long = intervalo) {
        val resta = maxOf(0L, espera - (System.currentTimeMillis() - desde))
        trabajo?.postDelayed({ capturar() }, resta)
    }

    private fun capturar() {
        // Sin sesión abierta con el indicador a la vista, no se captura nada.
        if (!capturando || !ControlNeuronasNativo.mostrando || Build.VERSION.SDK_INT < 30) { capturando = false; return }
        val t0 = System.currentTimeMillis()
        try {
            takeScreenshot(Display.DEFAULT_DISPLAY, ejecutor!!, object : TakeScreenshotCallback {
                override fun onSuccess(r: ScreenshotResult) {
                    try {
                        val hb = r.hardwareBuffer
                        val duro = Bitmap.wrapHardwareBuffer(hb, r.colorSpace)
                        val blando = duro?.copy(Bitmap.Config.ARGB_8888, false)
                        hb.close()
                        if (blando != null) {
                            val e = escalado(blando.width, blando.height)
                            val esc = if (e[0] == blando.width && e[1] == blando.height) blando else Bitmap.createScaledBitmap(blando, e[0], e[1], true)
                            val sal = ByteArrayOutputStream(64 * 1024)
                            esc.compress(Bitmap.CompressFormat.JPEG, calidad, sal)
                            publicar(esc.width, esc.height, sal.toByteArray())
                            if (esc !== blando) esc.recycle()
                            blando.recycle()
                        }
                    } catch (_: Throwable) { /* un cuadro perdido; sigue el siguiente */ }
                    val (iv, b) = intervaloSiguiente(intervalo, buenasSeguidas, false) // CTL1118F
                    intervalo = iv; buenasSeguidas = b
                    siguiente(t0)
                }

                override fun onFailure(codigo: Int) {
                    if (codigo == AccessibilityService.ERROR_TAKE_SCREENSHOT_INTERVAL_TIME_SHORT) {
                        // CTL1118F: el sistema dijo «demasiado pronto»: el intervalo sube y el turno se reintenta enseguida (antes se esperaban 500 ms).
                        demasiadoPronto++
                        val (iv, b) = intervaloSiguiente(intervalo, buenasSeguidas, true)
                        intervalo = iv; buenasSeguidas = b
                        siguiente(System.currentTimeMillis(), REINTENTO_DEMASIADO_PRONTO_MS)
                    } else {
                        siguiente(t0, 500) // pantalla apagada o ventana segura: se reintenta sin machacar
                    }
                }
            })
        } catch (_: Throwable) { siguiente(t0, 1000) }
    }

    /** `cuadro.bin` = 12 bytes (u32 nº, u16 ancho, u16 alto, u16 giro, u16 cero; little endian) + el JPEG. Un archivo, reemplazo atómico. */
    private fun publicar(ancho: Int, alto: Int, jpeg: ByteArray) {
        // FSG1116 · M3/M2: un cuadro que llega tras parar, en pausa o con la pantalla bloqueada no se escribe (y se borra el que hubiera).
        if (!capturando || !ControlEntradaNativo.puedePublicarCuadro()) { ControlEntradaNativo.borrarCuadro(); return }
        val numero = ControlEntradaNativo.numeroCuadro() // CTL1118F: numeración única de la sesión
        val giro = ControlEntradaNativo.medidas()[2]
        val c = ByteArray(12)
        for (i in 0 until 4) c[i] = ((numero ushr (8 * i)) and 0xFF).toByte()
        c[4] = (ancho and 0xFF).toByte(); c[5] = ((ancho shr 8) and 0xFF).toByte()
        c[6] = (alto and 0xFF).toByte(); c[7] = ((alto shr 8) and 0xFF).toByte()
        c[8] = (giro and 0xFF).toByte(); c[9] = ((giro shr 8) and 0xFF).toByte()
        val d = ControlEntradaNativo.carpeta()
        val tmp = File(d, ".${ControlEntradaNativo.CUADRO}.tmp")
        try {
            tmp.outputStream().use { it.write(c); it.write(jpeg) }
            tmp.renameTo(File(d, ControlEntradaNativo.CUADRO))
            ControlEntradaNativo.ultimoCuadroMs = System.currentTimeMillis() // CTL1117F
        } catch (_: Exception) {}
        if (!capturando) ControlEntradaNativo.borrarCuadro() // parar() llegó mientras se escribía
    }
}
