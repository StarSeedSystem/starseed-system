package app.starseed.nativa

// FF1221 · FFS1221-10 — La PUERTA PROPIA de Android: Astraura maneja ESTA tableta (control directo), no otra neurona.
// Lo escribe native/src-tauri/build.rs (control_entrada_parche.rs) junto a ControlEntradaStarSeed.kt; Rust
// (control_entrada_propia_android.rs) ya pasó el sobre por `decidir` (puerta encendida por la persona en ESTA neurona,
// pantalla desbloqueada, contraseña, pausa) antes de dejar aquí una petición `propia-*`. Aquí se vuelve a mirar todo
// en el instante de tocar, con lo que solo Android sabe:
//   · el servicio de accesibilidad encendido por la persona (si no, no hay `instancia`);
//   · pantalla no bloqueada (ilegible = bloqueada), ningún consentimiento de este control abierto, ninguna sesión remota;
//   · la regla G de «protegido» SIEMPRE (la lista generada desde control_regla_g.txt): diálogos de permisos,
//     instaladores, Ajustes, tiendas, credenciales y la propia StarSeed OS no se tocan;
//   · con una contraseña con el foco, ni texto ni toques sobre el teclado en pantalla (`tocaTeclado`);
//   · un toque o una tecla física de la persona pausa 3 s; Esc o Atrás dos veces paran hasta que la persona vuelva a
//     encender la puerta (Rust manda `propia-rearmar`);
//   · un cartel visible mientras Astraura actúa; sin cartel no se actúa.
// Rust <-> Kotlin por los mismos archivos que la entrada remota (`peticion-<id>.json` -> `resultado-<id>.json`).

import android.accessibilityservice.AccessibilityService
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.TextView
import java.io.File
import org.json.JSONArray
import org.json.JSONObject

object EntradaPropia {
    /** La MISMA ventana que `DOBLE_ESC_MS` de control_entrada_propia_logica.rs. */
    const val DOBLE_ESC_MS = 600L
    /** Sin órdenes durante este tiempo, el cartel se quita (la MISMA que `INDICADOR_INACTIVO_MS` de Rust). */
    const val INDICADOR_INACTIVO_MS = 8_000L
    const val TEXTO_INDICADOR = "Astraura está manejando esta tableta. Toca la pantalla para pausar; Esc o Atrás dos veces para parar."
    const val MAX_ELEMENTOS = 150
    const val MAX_NOMBRE = 120
    const val MAX_VALOR = 60
    /** El Atrás que manda Astraura no cuenta como tecla de la persona durante este tiempo. */
    const val TECLA_PROPIA_MS = 400L
    private const val MAX_NODOS_RECORRIDOS = 4_000
    private const val CANAL = "starseed-control-directo"
    private const val ID_AVISO = 47163
    /** La MISMA marca que `ARCHIVO_PARADA` de control_entrada_propia_android_logica.rs (en la carpeta del puente). */
    const val ARCHIVO_PARADA = "propia-parada"

    /** true mientras Astraura actúa en esta tableta (cartel a la vista). El servicio usa entonces la regla de la puerta propia. */
    @Volatile var activa = false
    /** Esc o Atrás dos veces: parada hasta que Rust la rearme. Queda también en disco (`ARCHIVO_PARADA`) al momento. */
    @Volatile var parada = try { File(File(ControlEntradaNativo.contexto().filesDir, "starseed/${ControlEntradaNativo.CARPETA}"), ARCHIVO_PARADA).exists() } catch (_: Throwable) { false }
    /**
     * La puerta está concedida en esta neurona (lo dice Rust en cada `propia-estado` y al apagar con `propia-puerta`). Con
     * ella se escuchan teclas y toques de la persona SIEMPRE, no solo con el cartel a la vista.
     */
    @Volatile var concedida = false
    @Volatile private var ultimoEsc = 0L
    @Volatile private var teclaPropiaHasta = 0L

    private val principal = Handler(Looper.getMainLooper())
    private var cartel: View? = null
    private var vigia: View? = null
    private var plan: Plan? = null
    private var tablaActual: Tabla? = null
    private var numeroTabla = 0
    private val apagarSolo = Runnable { if (plan == null) apagar() }

    private class Plan(val id: Long, val pasos: JSONArray, val plazo: Long) {
        var i = 0
        var hechos = 0
    }
    private class Fila(val nodo: AccessibilityNodeInfo, val marco: Rect, val nombre: String)
    private class Tabla(val id: String, val filas: List<Fila>)

    // ───────────── decisiones puras (Rust repite cada una) ─────────────

    /**
     * La cascada de la puerta propia: la MISMA que `motivo_propio` de control_entrada_propia_android_logica.rs, cláusula a
     * cláusula y en el mismo orden. null = se puede actuar.
     */
    fun motivoPropio(servicio: Boolean, remota: Boolean, parada: Boolean, bloqueada: Boolean, congelada: Boolean, protegida: Boolean, msDesdeToque: Long): String? {
        if (!servicio) return "sin-servicio"
        if (parada) return "parada"
        if (bloqueada) return "pantalla-bloqueada"
        if (remota) return "sesion-remota"
        if (congelada) return "dialogo-abierto"
        if (msDesdeToque < ControlEntradaNativo.PAUSA_LOCAL_MS) return "pausa-local"
        if (protegida) return "regla-g"
        return null
    }

    /** La MISMA cuenta que `DobleEsc::esc` de Rust: true si este Esc es el segundo dentro de `DOBLE_ESC_MS`. */
    fun dobleEsc(ahora: Long): Boolean {
        val par = ultimoEsc != 0L && ahora - ultimoEsc <= DOBLE_ESC_MS
        ultimoEsc = if (par) 0L else ahora
        return par
    }

    fun enPausa(): Boolean = parada || System.currentTimeMillis() - ControlEntradaNativo.ultimoToqueLocal < ControlEntradaNativo.PAUSA_LOCAL_MS

    fun esContrasena(n: AccessibilityNodeInfo?): Boolean = try { n?.isPassword == true } catch (_: Throwable) { true }

    /** ¿Contraseña con el foco? Sin ventana activa legible o con un fallo: null (no se sabe). Sin foco de texto: false. */
    fun focoEsContrasena(s: AccessibilityService): Boolean? {
        return try {
            val raiz = s.rootInActiveWindow ?: return null
            raiz.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.isPassword == true
        } catch (_: Throwable) { null }
    }

    /** Escribe o borra la marca de parada en disco, al momento (Rust la lee en `refrescar` aunque el servicio no conteste). */
    private fun marcarParada(si: Boolean) {
        try {
            val d = File(ControlEntradaNativo.contexto().filesDir, "starseed/${ControlEntradaNativo.CARPETA}").apply { mkdirs() }
            val f = File(d, ARCHIVO_PARADA)
            if (si) f.writeText(System.currentTimeMillis().toString()) else f.delete()
        } catch (_: Throwable) { }
    }

    // ───────────── lo que solo Android sabe ─────────────

    private fun bloqueada(ctx: Context): Boolean =
        try { (ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (_: Throwable) { true }

    /**
     * La regla G de «protegido» con TODAS las ventanas a la vista (por paquete y tipo, nunca por títulos). La contraseña
     * no entra aquí: con su foco se puede tocar FUERA del teclado (para salir del campo); el texto y el teclado se niegan aparte.
     */
    fun protegida(s: AccessibilityService): Boolean {
        val bloqueada = try { (s.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (_: Throwable) { true }
        val vs = ArrayList<Pair<String?, Boolean>>()
        try {
            for (w in s.windows ?: emptyList<AccessibilityWindowInfo>()) {
                if (w.type == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY) continue
                val p = try { w.root?.packageName?.toString() } catch (_: Throwable) { null }
                vs.add(Pair(p, w.type == AccessibilityWindowInfo.TYPE_APPLICATION))
            }
        } catch (_: Throwable) { vs.clear() }
        if (vs.isEmpty()) try { s.rootInActiveWindow?.packageName?.toString()?.let { vs.add(Pair(it, true)) } } catch (_: Throwable) { }
        return ControlEntradaNativo.reglaG(vs, s.packageName, bloqueada, ControlEntradaNativo.congelado(), false)
    }

    /**
     * ¿Alguna ventana de StarSeed misma a la vista (actividad, diálogo o lo que sea, salvo las de accesibilidad)? null si no
     * se pueden leer las ventanas. Rust lo usa como «lo propio» (`own_window`); la regla G lo niega igual al tocar.
     */
    fun propiaALaVista(s: AccessibilityService): Boolean? {
        return try {
            val yo = s.packageName.lowercase()
            val ws = s.windows ?: return null
            ws.any { w -> w.type != AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY && (try { w.root?.packageName?.toString()?.lowercase() } catch (_: Throwable) { null }) == yo }
        } catch (_: Throwable) { null }
    }

    /** Segundo cinturón: el paquete del nodo que se va a tocar (sin paquete, de la lista o la propia app = no). */
    fun nodoProtegido(n: AccessibilityNodeInfo?): Boolean {
        val p = try { n?.packageName?.toString()?.lowercase() } catch (_: Throwable) { null }
        val yo = ControlEntradaNativo.contexto().packageName.lowercase()
        return p == null || p in ReglaGLista.PROTEGIDOS || p == yo
    }

    private fun motivoAhora(s: ServicioControlEntrada?, mirarVentanas: Boolean = true): String? {
        val bloqueada = try { (ControlEntradaNativo.contexto().getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (_: Throwable) { true }
        return motivoPropio(
            s != null,
            ControlNeuronasNativo.mostrando,
            parada,
            bloqueada,
            ControlEntradaNativo.congelado(),
            mirarVentanas && s != null && protegida(s),
            System.currentTimeMillis() - ControlEntradaNativo.ultimoToqueLocal,
        )
    }

    /** ¿Algún punto cae sobre el teclado en pantalla con una contraseña con el foco? Ante la duda, sí. */
    private fun tocaTecladoConContrasena(s: AccessibilityService, puntos: List<FloatArray>): Boolean {
        val contrasena = focoEsContrasena(s) ?: true
        if (!contrasena) return false
        val teclados = ArrayList<FloatArray>()
        try {
            for (w in s.windows ?: emptyList<AccessibilityWindowInfo>()) {
                if (w.type != AccessibilityWindowInfo.TYPE_INPUT_METHOD) continue
                val r = Rect(); w.getBoundsInScreen(r)
                teclados.add(floatArrayOf(r.left.toFloat(), r.top.toFloat(), r.right.toFloat(), r.bottom.toFloat()))
            }
        } catch (_: Throwable) { return true }
        return ControlEntradaNativo.tocaTeclado(contrasena, teclados, puntos)
    }

    private fun no(motivo: String): JSONObject = JSONObject().put("ok", false).put("motivo", motivo)
    private fun si(): JSONObject = JSONObject().put("ok", true)

    // ───────────── peticiones de Rust (hilo principal) ─────────────

    /** null = se contesta más tarde (`ControlEntradaNativo.contestar`). */
    fun responder(p: JSONObject, srv: ServicioControlEntrada?): JSONObject? = when (p.optString("tipo")) {
        "propia-estado" -> estado(p, srv)
        "propia-eventos" -> eventos(p, srv)
        "propia-elemento" -> elemento(p, srv)
        "propia-tabla" -> tabla(srv)
        "propia-abrir" -> abrir(p, srv)
        "propia-soltar" -> { soltar(); si() }
        "propia-rearmar" -> { marcarParada(false); parada = false; ultimoEsc = 0L; si() }
        "propia-puerta" -> { ponerConcedida(p.optBoolean("concedida", false), srv); si() }
        else -> no("sin-soporte")
    }

    private fun estado(p: JSONObject, s: ServicioControlEntrada?): JSONObject {
        // Rust pregunta con `concedida` solo con la puerta concedida en disco: desde ahí se escucha siempre.
        if (p.optBoolean("concedida", false)) ponerConcedida(true, s)
        val o = JSONObject().put("servicio", s != null).put("parada", parada).put("activa", activa)
        val t = ControlEntradaNativo.ultimoToqueLocal
        o.put("desde_toque_ms", if (t == 0L) -1L else System.currentTimeMillis() - t)
        if (s == null) return o
        val ctx = ControlEntradaNativo.contexto()
        o.put("bloqueada", try { (ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked } catch (_: Throwable) { JSONObject.NULL })
        // Sin foco de texto: no hay contraseña con el foco. Si no se puede leer: null (Rust niega el texto).
        o.put("contrasena", focoEsContrasena(s) ?: JSONObject.NULL)
        o.put("congelada", ControlEntradaNativo.congelado())
        o.put("remota", ControlNeuronasNativo.mostrando)
        o.put("protegida", try { protegida(s) } catch (_: Throwable) { true })
        o.put("propia", propiaALaVista(s) ?: JSONObject.NULL)
        return o
    }

    /** Pone el cartel (si no está) y marca la puerta como actuando. null si se puede seguir. */
    private fun empezarActuacion(s: ServicioControlEntrada): String? {
        if (!ponerIndicador(s)) return "sin-indicador"
        activa = true
        principal.removeCallbacks(apagarSolo)
        return null
    }

    private fun programarApagado() {
        principal.removeCallbacks(apagarSolo)
        principal.postDelayed(apagarSolo, INDICADOR_INACTIVO_MS)
    }

    private fun eventos(p: JSONObject, s: ServicioControlEntrada?): JSONObject? {
        motivoAhora(s)?.let { return no(it) }
        if (plan != null) return no("ocupado")
        val pasos = p.optJSONArray("pasos") ?: return no("sin-soporte")
        empezarActuacion(s!!)?.let { return no(it) }
        lanzarPlan(p.optLong("id", 0L), pasos, p.optLong("plazo_ms", 5_000L))
        return null
    }

    private fun lanzarPlan(id: Long, pasos: JSONArray, plazoMs: Long) {
        plan = Plan(id, pasos, System.currentTimeMillis() + plazoMs.coerceIn(500L, 30_000L) - 250L)
        principal.post { seguir() }
    }

    private fun acabar(r: JSONObject) {
        val pl = plan ?: return
        plan = null
        if (r.optBoolean("ok", false)) r.put("pasos", pl.hechos) else r.put("hechos", pl.hechos)
        ControlEntradaNativo.contestar(pl.id, r)
        programarApagado()
    }

    /** Un paso cada vez, en orden; antes de CADA paso se vuelve a mirar todo. */
    private fun seguir() {
        val pl = plan ?: return
        val s = ServicioControlEntrada.instancia
        if (pl.i >= pl.pasos.length()) { acabar(si()); return }
        if (System.currentTimeMillis() > pl.plazo) { acabar(no("plazo")); return }
        motivoAhora(s)?.let { acabar(no(it)); return }
        val paso = pl.pasos.optJSONObject(pl.i) ?: run { acabar(no("sin-soporte")); return }
        pl.i++
        when (paso.optString("paso")) {
            "pausa" -> principal.postDelayed({ if (plan === pl) { pl.hechos++; seguir() } }, paso.optLong("ms", 0L).coerceIn(0L, 5_000L))
            "gesto" -> gesto(s!!, paso, pl)
            "nodo" -> pasoHecho(pl, nodo(s!!, paso))
            "tecla" -> pasoHecho(pl, tecla(s!!, paso.optString("cual")))
            "texto" -> pasoHecho(pl, escribir(s!!, paso.optString("texto")))
            else -> acabar(no("sin-soporte"))
        }
    }

    private fun pasoHecho(pl: Plan, motivo: String?) {
        if (plan !== pl) return
        if (motivo != null) { acabar(no(motivo)); return }
        pl.hechos++
        principal.post { seguir() }
    }

    // ───────────── gestos: por la MISMA cola que la sesión remota (trozos de 200 ms, regla G y teclado antes de cada uno) ─────────────

    private fun gesto(s: ServicioControlEntrada, paso: JSONObject, pl: Plan) {
        val pts = paso.optJSONArray("puntos")
        if (pts == null || pts.length() == 0) { acabar(no("sin-soporte")); return }
        val m = ControlEntradaNativo.medidas()
        val w = maxOf(1f, (m[0] - 1).toFloat())
        val h = maxOf(1f, (m[1] - 1).toFloat())
        val puntos = ArrayList<FloatArray>()
        val norm = JSONArray()
        for (k in 0 until pts.length()) {
            val q = pts.optJSONArray(k) ?: run { acabar(no("sin-soporte")); return }
            var x = q.optDouble(0, -1.0).toFloat()
            var y = q.optDouble(1, -1.0).toFloat()
            // Donde empieza el dedo tiene que estar en la pantalla; el resto de un deslizamiento se recorta al borde.
            if (k == 0 && (x < 0f || y < 0f || x > w || y > h)) { acabar(no("fuera-de-pantalla")); return }
            x = x.coerceIn(0f, w)
            y = y.coerceIn(0f, h)
            puntos.add(floatArrayOf(x, y))
            norm.put(JSONArray().put((x / w).toDouble()).put((y / h).toDouble()).put(q.optLong(2, 0L)))
        }
        // FF1221D6: ningún punto sobre el teclado con una contraseña con el foco; `bombear` lo vuelve a mirar en cada trozo.
        if (tocaTecladoConContrasena(s, puntos)) { acabar(no("secure-field")); return }
        val cortes = s.cortes
        val cancelados = s.cancelados
        val toque = ControlEntradaNativo.ultimoToqueLocal
        val r = s.gestoPropio(JSONObject().put("dedos", JSONArray().put(JSONObject().put("id", 0).put("puntos", norm))))
        if (!r.optBoolean("ok", false)) { acabar(no("ocupado")); return }
        esperarGesto(s, pl, cortes, cancelados, toque)
    }

    /** Espera a que la cola acabe. Un toque de la persona, un corte (regla G, teclado, soltar) o una cancelación = no hecho. */
    private fun esperarGesto(s: ServicioControlEntrada, pl: Plan, cortes: Int, cancelados: Int, toque: Long) {
        principal.postDelayed({
            if (plan === pl) {
                when {
                    ControlEntradaNativo.ultimoToqueLocal != toque -> acabar(no("pausa-local"))
                    parada -> acabar(no("parada"))
                    s.cortes != cortes -> acabar(no("regla-g"))
                    s.cancelados != cancelados -> acabar(no("gesto-cancelado"))
                    s.enCola() -> esperarGesto(s, pl, cortes, cancelados, toque)
                    else -> { pl.hechos++; seguir() }
                }
            }
        }, 16L)
    }

    // ───────────── modo fondo: acciones de accesibilidad sobre el nodo del punto (sin gesto) ─────────────

    /** El nodo más profundo bajo el punto, en la ventana de más arriba que lo contiene, que cumple `quiere` (o un antepasado). */
    private fun nodoEn(s: AccessibilityService, x: Float, y: Float, quiere: (AccessibilityNodeInfo) -> Boolean): AccessibilityNodeInfo? {
        val xi = x.toInt()
        val yi = y.toInt()
        val ventanas = try { s.windows } catch (_: Throwable) { null } ?: return null
        for (w in ventanas) {
            if (w.type == AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY) continue
            val r = Rect()
            w.getBoundsInScreen(r)
            if (!r.contains(xi, yi)) continue
            var n: AccessibilityNodeInfo? = w.root ?: return null
            var mejor: AccessibilityNodeInfo? = null
            var profundidad = 0
            while (n != null && profundidad < 64) {
                if (quiere(n)) mejor = n
                var siguiente: AccessibilityNodeInfo? = null
                for (i in n.childCount - 1 downTo 0) { // los últimos hijos se dibujan encima
                    val c = n.getChild(i) ?: continue
                    val b = Rect()
                    c.getBoundsInScreen(b)
                    if (c.isVisibleToUser && b.contains(xi, yi)) { siguiente = c; break }
                }
                n = siguiente
                profundidad++
            }
            return mejor
        }
        return null
    }

    private fun nodo(s: ServicioControlEntrada, paso: JSONObject): String? {
        val x = paso.optDouble("x", -1.0).toFloat()
        val y = paso.optDouble("y", -1.0).toFloat()
        val accion = paso.optString("accion")
        val id = when (accion) {
            "clic" -> AccessibilityNodeInfo.ACTION_CLICK
            "largo" -> AccessibilityNodeInfo.ACTION_LONG_CLICK
            "adelante" -> AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
            "atras" -> AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
            else -> return "sin-soporte"
        }
        val quiere: (AccessibilityNodeInfo) -> Boolean = when (accion) {
            "clic" -> { n -> n.isClickable }
            "largo" -> { n -> n.isLongClickable }
            else -> { n -> n.isScrollable }
        }
        if (tocaTecladoConContrasena(s, listOf(floatArrayOf(x, y)))) return "secure-field"
        val n = nodoEn(s, x, y, quiere) ?: return "sin-elemento"
        if (nodoProtegido(n)) return "regla-g"
        return if (n.performAction(id)) null else "no-aplicado"
    }

    // ───────────── teclas y texto ─────────────

    private fun foco(s: AccessibilityService): AccessibilityNodeInfo? =
        try { s.rootInActiveWindow?.findFocus(AccessibilityNodeInfo.FOCUS_INPUT) } catch (_: Throwable) { null }

    private fun tecla(s: ServicioControlEntrada, cual: String): String? {
        val ok = when (cual) {
            "atras" -> { teclaPropiaHasta = System.currentTimeMillis() + TECLA_PROPIA_MS; s.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK) }
            "inicio" -> s.performGlobalAction(AccessibilityService.GLOBAL_ACTION_HOME)
            "recientes" -> s.performGlobalAction(AccessibilityService.GLOBAL_ACTION_RECENTS)
            "notificaciones" -> s.performGlobalAction(AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS)
            "intro" -> if (Build.VERSION.SDK_INT >= 30) {
                val f = foco(s) ?: return "sin-campo"
                if (nodoProtegido(f)) return "regla-g"
                f.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
            } else return "sin-soporte"
            "borrar" -> return escribir(s, "\b")
            else -> return "sin-soporte"
        }
        return if (ok) null else "no-aplicado"
    }

    /** Texto (y `\b` = borrar el último carácter) en el campo con el foco. Nunca en una contraseña: ni se lee ni se escribe. */
    private fun escribir(s: ServicioControlEntrada, t: String): String? {
        val foco = foco(s) ?: return "sin-campo"
        if (esContrasena(foco)) return "secure-field"
        if (!foco.isEditable) return "sin-campo"
        if (nodoProtegido(foco)) return "regla-g"
        val previo = if (Build.VERSION.SDK_INT >= 26 && foco.isShowingHintText) "" else (foco.text?.toString() ?: "")
        val nuevo = StringBuilder(previo)
        for (ch in t) {
            if (ch == '\b') {
                val v = nuevo.toString()
                val cp = v.codePointCount(0, v.length)
                if (cp > 0) nuevo.setLength(v.offsetByCodePoints(0, cp - 1))
            } else if (ch != '\u001b') nuevo.append(ch)
        }
        val a = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, nuevo.toString()) }
        return if (foco.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, a)) null else "no-aplicado"
    }

    // ───────────── tabla de elementos (`#N`) ─────────────

    private fun rolDe(n: AccessibilityNodeInfo): String {
        val c = (n.className?.toString() ?: "").substringAfterLast('.').lowercase()
        return when {
            n.isEditable || c.contains("edittext") -> "textfield"
            c.contains("switch") -> "switch"
            c.contains("checkbox") -> "checkbox"
            c.contains("radiobutton") -> "radio"
            c.contains("seekbar") -> "slider"
            n.isCheckable -> "checkbox"
            n.isScrollable && !n.isClickable -> "scroll"
            c.contains("image") -> "image"
            else -> "button"
        }
    }

    /** Cómo se llama un elemento. De un campo (y SIEMPRE de una contraseña) nunca su contenido: su descripción o su pista. */
    fun nombreDe(n: AccessibilityNodeInfo): String {
        val pista = if (Build.VERSION.SDK_INT >= 26) n.hintText?.toString() else null
        val id = n.viewIdResourceName?.substringAfterLast('/')
        val t = if (n.isPassword || n.isEditable) {
            n.contentDescription?.toString() ?: pista ?: id ?: ""
        } else {
            n.text?.toString()?.takeIf { it.isNotBlank() } ?: n.contentDescription?.toString() ?: pista ?: id ?: ""
        }
        return t.filter { !it.isISOControl() }.take(MAX_NOMBRE)
    }

    /** El valor de un campo editable que NO es contraseña (≤ 60). */
    fun valorDe(n: AccessibilityNodeInfo): String? {
        if (esContrasena(n) || !n.isEditable) return null
        if (Build.VERSION.SDK_INT >= 26 && n.isShowingHintText) return ""
        return (n.text?.toString() ?: "").filter { !it.isISOControl() }.take(MAX_VALOR)
    }

    private fun tabla(s: ServicioControlEntrada?): JSONObject {
        if (s == null) return no("sin-servicio")
        if (bloqueada(s)) return no("pantalla-bloqueada")
        val raiz = try { s.rootInActiveWindow } catch (_: Throwable) { null } ?: return no("sin-ventana")
        val id = "a" + (++numeroTabla)
        val filas = ArrayList<Fila>()
        val lista = JSONArray()
        val o = JSONObject().put("ok", true).put("tabla", id).put("paquete", raiz.packageName?.toString() ?: JSONObject.NULL)
        if (protegida(s)) {
            tablaActual = Tabla(id, filas)
            return o.put("protegida", true).put("elementos", lista)
        }
        val pila = ArrayList<AccessibilityNodeInfo>()
        pila.add(raiz)
        var recorridos = 0
        while (pila.isNotEmpty() && filas.size < MAX_ELEMENTOS && recorridos < MAX_NODOS_RECORRIDOS) {
            val n = pila.removeAt(pila.size - 1)
            recorridos++
            for (i in n.childCount - 1 downTo 0) n.getChild(i)?.let { pila.add(it) } // orden de lectura: el primer hijo sale antes
            if (!n.isVisibleToUser) continue
            if (!(n.isClickable || n.isLongClickable || n.isEditable || n.isCheckable || n.isScrollable)) continue
            val r = Rect()
            n.getBoundsInScreen(r)
            if (r.width() <= 0 || r.height() <= 0) continue
            val nombre = nombreDe(n)
            filas.add(Fila(n, r, nombre))
            val e = JSONObject()
                .put("n", filas.size)
                .put("rol", rolDe(n))
                .put("nombre", nombre)
                .put("marco", JSONArray().put(r.left).put(r.top).put(r.width()).put(r.height()))
                .put("habilitado", n.isEnabled)
                .put("origen", n.packageName?.toString() ?: "")
                .put("editable", n.isEditable)
                .put("contrasena", esContrasena(n))
            valorDe(n)?.let { e.put("valor", it) }
            lista.put(e)
        }
        tablaActual = Tabla(id, filas)
        return o.put("protegida", false).put("elementos", lista)
    }

    /** `#N`: el elemento sigue siendo el mismo (marco y nombre) o es `obsoleto`; la regla y el paquete se miran al actuar. */
    private fun elemento(p: JSONObject, s: ServicioControlEntrada?): JSONObject? {
        motivoAhora(s)?.let { return no(it) }
        if (plan != null) return no("ocupado")
        val t = tablaActual ?: return no("obsoleto")
        val pedida = p.optString("tabla", "")
        if (pedida.isNotEmpty() && pedida != t.id) return no("obsoleto")
        val fila = t.filas.getOrNull(p.optInt("n", 0) - 1) ?: return no("obsoleto")
        val n = fila.nodo
        val ahora = Rect()
        val sigue = try { n.refresh() && run { n.getBoundsInScreen(ahora); ahora == fila.marco } && nombreDe(n) == fila.nombre } catch (_: Throwable) { false }
        if (!sigue) return no("obsoleto")
        if (nodoProtegido(n)) return no("regla-g")
        val accion = p.optString("accion")
        // Lo que se niega sin tocar nada, antes de poner el cartel.
        when (accion) {
            "type" -> {
                if (esContrasena(n)) return no("secure-field")
                if (!n.isEditable) return no("sin-campo")
            }
            "press", "focus" -> {}
            else -> return no("sin-soporte")
        }
        empezarActuacion(s!!)?.let { return no(it) }
        val r: JSONObject? = when (accion) {
            "press" -> if (p.optString("modo") == "conducir") {
                // Como una persona: un toque en el centro, por la cola de gestos (regla G y teclado en cada trozo).
                val paso = JSONObject().put("paso", "gesto").put("puntos", JSONArray().put(JSONArray().put(fila.marco.exactCenterX().toDouble()).put(fila.marco.exactCenterY().toDouble()).put(0)))
                lanzarPlan(p.optLong("id", 0L), JSONArray().put(paso), p.optLong("plazo_ms", 3_000L))
                null
            } else {
                var c: AccessibilityNodeInfo? = n
                var k = 0
                while (c != null && !c.isClickable && k < 8) { c = c.parent; k++ }
                if (c == null || nodoProtegido(c)) no("sin-elemento")
                else if (c.performAction(AccessibilityNodeInfo.ACTION_CLICK)) si() else no("no-aplicado")
            }
            "focus" -> if (n.performAction(if (n.isFocusable) AccessibilityNodeInfo.ACTION_FOCUS else AccessibilityNodeInfo.ACTION_ACCESSIBILITY_FOCUS)) si() else no("no-aplicado")
            else -> {
                n.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
                val a = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, p.optString("texto")) }
                if (esContrasena(n)) no("secure-field") else if (n.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, a)) si() else no("no-aplicado")
            }
        }
        if (r != null) programarApagado()
        return r
    }

    // ───────────── abrir ─────────────

    private fun prohibido(paquete: String): Boolean {
        val p = paquete.lowercase()
        return p in ReglaGLista.PROTEGIDOS || p in ReglaGLista.SISTEMA || p == ControlEntradaNativo.contexto().packageName.lowercase()
    }

    /** Abrir una app (por paquete o por su nombre en el lanzador) o un enlace http(s). Nunca Ajustes, tiendas, instaladores ni StarSeed OS. */
    private fun abrir(p: JSONObject, s: ServicioControlEntrada?): JSONObject {
        // Abrir no toca ninguna ventana: se puede salir de una protegida (como Inicio); todo lo demás se mira igual.
        motivoAhora(s, mirarVentanas = false)?.let { return no(it) }
        val ctx: Context = s ?: return no("sin-servicio")
        val pm = ctx.packageManager
        val que = p.optString("que").trim()
        val i: Intent = when (p.optString("clase")) {
            "enlace" -> {
                val u = Uri.parse(que)
                if (u.scheme != "https" && u.scheme != "http") return no("sin-soporte")
                val intento = Intent(Intent.ACTION_VIEW, u)
                val destino = try { pm.resolveActivity(intento, 0)?.activityInfo?.packageName } catch (_: Throwable) { null }
                if (destino != null && prohibido(destino)) return no("regla-g") // p. ej. un enlace de la tienda
                intento
            }
            "paquete" -> {
                if (prohibido(que)) return no("regla-g")
                pm.getLaunchIntentForPackage(que) ?: return no("sin-app")
            }
            "nombre" -> {
                val lanzador = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                val apps = try { pm.queryIntentActivities(lanzador, PackageManager.MATCH_ALL) } catch (_: Throwable) { emptyList() }
                val iguales = apps.filter { it.loadLabel(pm).toString().equals(que, ignoreCase = true) }.map { it.activityInfo.packageName }.distinct()
                if (iguales.size != 1) return no(if (iguales.isEmpty()) "sin-app" else "ambiguo")
                if (prohibido(iguales[0])) return no("regla-g")
                pm.getLaunchIntentForPackage(iguales[0]) ?: return no("sin-app")
            }
            else -> return no("sin-soporte")
        }
        empezarActuacion(s)?.let { return no(it) }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val r = try { ctx.startActivity(i); si() } catch (_: Throwable) { no("no-aplicado") }
        programarApagado()
        return r
    }

    // ───────────── la persona: toques y teclas físicas ─────────────

    private fun toqueDeLaPersona() {
        ControlEntradaNativo.toqueLocal()
        ServicioControlEntrada.instancia?.cortar()
        plan?.let { acabar(no("pausa-local")) }
    }

    /** Desde `ServicioControlEntrada.onKeyEvent`. Nunca se traga la tecla; solo mira. */
    fun teclaFisica(ev: KeyEvent) {
        if (!activa && !concedida) return
        if (ev.action != KeyEvent.ACTION_DOWN || ev.repeatCount != 0) return
        val ahora = System.currentTimeMillis()
        // El Atrás que acaba de mandar Astraura (performGlobalAction) no es de la persona.
        if (ev.keyCode == KeyEvent.KEYCODE_BACK && ahora < teclaPropiaHasta) return
        val esc = ev.keyCode == KeyEvent.KEYCODE_ESCAPE || ev.keyCode == KeyEvent.KEYCODE_BACK
        // Cualquier tecla de la persona pausa 3 s; Esc o Atrás dos veces, además, paran.
        ControlEntradaNativo.toqueLocal()
        ServicioControlEntrada.instancia?.cortar()
        plan?.let { acabar(no("pausa-local")) }
        if (esc && dobleEsc(ahora)) parar("esc-doble")
    }

    /** Esc doble: todo se corta, el cartel se quita y la puerta queda parada hasta `propia-rearmar`. */
    fun parar(motivo: String) {
        parada = true
        marcarParada(true)
        soltar()
        plan?.let { acabar(no("parada").put("detalle", motivo)) }
        apagar()
    }

    /** `release all`, Esc doble o el servicio que se va: tira el plan, la cola y los dedos. */
    fun soltar() {
        plan?.let { acabar(no("parada")) }
        ServicioControlEntrada.instancia?.cortar()
    }

    fun alIrseElServicio() {
        plan?.let { acabar(no("sin-servicio")) }
        apagar()
        quitarVigia(null) // la ventana se va con el servicio; `alConectar` la vuelve a poner
    }

    // ───────────── el cartel ─────────────

    private fun dp(ctx: Context, v: Int): Int = (v * ctx.resources.displayMetrics.density).toInt()

    /**
     * El cartel: una ventana de accesibilidad (no necesita «Mostrar sobre otras apps») que NO se toca (los toques de
     * Astraura pasan por debajo). Con él va siempre el vigía (`ponerVigia`).
     */
    private fun ponerIndicador(s: AccessibilityService): Boolean {
        if (!ponerVigia(s)) return false
        if (cartel != null) return true
        val wm = s.getSystemService(WindowManager::class.java) ?: return false
        return try {
            val t = TextView(s).apply {
                text = TEXTO_INDICADOR
                setTextColor(Color.WHITE)
                textSize = 13f
                setPadding(dp(s, 12), dp(s, 6), dp(s, 12), dp(s, 6))
                background = GradientDrawable().apply { cornerRadius = dp(s, 14).toFloat(); setColor(Color.argb(235, 24, 24, 32)); setStroke(dp(s, 2), Color.rgb(140, 110, 255)) }
            }
            val pc = WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.TRANSLUCENT,
            )
            pc.gravity = Gravity.TOP or Gravity.CENTER_HORIZONTAL
            pc.y = dp(s, 6)
            wm.addView(t, pc)
            cartel = t
            avisar(s, true)
            true
        } catch (_: Throwable) {
            quitarIndicador(s)
            false
        }
    }

    /**
     * El vigía: una ventana de accesibilidad de 1×1 px que oye ACTION_OUTSIDE, un toque de la persona en cualquier sitio.
     * Vive mientras la puerta esté concedida (o el cartel a la vista), no solo mientras Astraura actúa.
     */
    fun ponerVigia(s: AccessibilityService): Boolean {
        if (vigia != null) return true
        val wm = s.getSystemService(WindowManager::class.java) ?: return false
        return try {
            val v = View(s)
            v.setOnTouchListener { _, ev ->
                if (ev.actionMasked == MotionEvent.ACTION_OUTSIDE) { if (!ControlEntradaNativo.esGestoPropio()) toqueDeLaPersona() else ControlEntradaNativo.ignorado() } else if (ev.actionMasked == MotionEvent.ACTION_DOWN && ControlEntradaNativo.toqueFisico(ev)) toqueDeLaPersona()
                false
            }
            val pv = WindowManager.LayoutParams(
                1, 1, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH,
                PixelFormat.TRANSLUCENT,
            )
            pv.gravity = Gravity.TOP or Gravity.START
            wm.addView(v, pv)
            vigia = v
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun quitarVigia(ctx: Context?) {
        val c = ctx ?: ServicioControlEntrada.instancia
        val v = vigia ?: return
        try { c?.getSystemService(WindowManager::class.java)?.removeView(v) } catch (_: Throwable) { }
        vigia = null
    }

    /** Rust dice si la puerta está concedida: con ella el vigía queda puesto; sin ella, fuera (si no hay cartel). */
    private fun ponerConcedida(si: Boolean, s: ServicioControlEntrada?) {
        concedida = si
        if (si) { if (s != null) ponerVigia(s) } else if (cartel == null) quitarVigia(s)
    }

    /** El servicio acaba de conectarse: si la puerta estaba concedida, vuelve el vigía. */
    fun alConectar(s: AccessibilityService) {
        if (concedida) ponerVigia(s)
    }

    private fun quitarIndicador(ctx: Context?) {
        val c = ctx ?: ServicioControlEntrada.instancia
        val wm = try { c?.getSystemService(WindowManager::class.java) } catch (_: Throwable) { null }
        cartel?.let { try { wm?.removeView(it) } catch (_: Throwable) { } }
        cartel = null
        if (c != null) avisar(c, false)
    }

    /** Deja de actuar: sin cartel, sin aviso. */
    private fun apagar() {
        principal.removeCallbacks(apagarSolo)
        activa = false
        quitarIndicador(null)
        if (!concedida) quitarVigia(null)
    }

    /** El aviso en la barra, con el mismo texto que el cartel (si Android deja avisar; el cartel ya basta para actuar). */
    private fun avisar(ctx: Context, si: Boolean) {
        try {
            val nm = ctx.getSystemService(NotificationManager::class.java) ?: return
            if (!si) { nm.cancel(ID_AVISO); return }
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CANAL) == null) {
                nm.createNotificationChannel(NotificationChannel(CANAL, "Astraura maneja esta tableta", NotificationManager.IMPORTANCE_LOW).apply { description = "Aviso mientras Astraura actúa en esta tableta con la puerta encendida" })
            }
            @Suppress("DEPRECATION")
            val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(ctx, CANAL) else Notification.Builder(ctx)
            b.setSmallIcon(ctx.applicationInfo.icon)
                .setContentTitle("Astraura está manejando esta tableta")
                .setContentText(TEXTO_INDICADOR)
                .setStyle(Notification.BigTextStyle().bigText(TEXTO_INDICADOR))
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_STATUS)
            nm.notify(ID_AVISO, b.build())
        } catch (_: Throwable) { /* sin permiso de avisos: queda el cartel */ }
    }
}
