// Lo copia native/src-tauri/build.rs en el proyecto Android que genera Tauri (no editar allí).
// Contrato: architecture/abrir-con-starseed-os-1223.md (ABR1223).
package app.starseed.nativa

import android.app.Activity
import android.content.ContentResolver
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.webkit.MimeTypeMap
import android.widget.Toast
import java.io.File
import java.io.InputStream
import java.util.UUID

/**
 * «Abrir con StarSeed OS» y «Compartir» de Android.
 *
 * El permiso para leer un `content://` es de la actividad que lo recibe y caduca con ella, y Rust no sabe leerlo:
 * por eso esta actividad, sin pantalla propia, COPIA lo recibido a la carpeta de la app, deja la ruta en el buzón
 * que lee archivos_abiertos.rs y abre StarSeed OS. Nada sale del aparato: la persona decide después.
 */
class AbrirConStarSeed : Activity() {
    override fun onCreate(estado: Bundle?) {
        super.onCreate(estado)
        // Si Android la vuelve a crear (giro de pantalla), la copia de la primera vez sigue en su hilo.
        if (estado != null) return
        val recibido = intent
        Toast.makeText(this, "Abriendo con StarSeed OS…", Toast.LENGTH_SHORT).show()
        Thread({
            var fallo: String? = null
            val rutas = try {
                copiarTodo(recibido)
            } catch (e: Exception) {
                fallo = "No se pudo leer el archivo (${e.javaClass.simpleName})."
                emptyList()
            }
            if (rutas.isEmpty() && fallo == null) fallo = "Esa app no compartió ningún archivo que se pueda leer."
            if (rutas.isNotEmpty()) dejarEnBuzon(rutas)
            Handler(Looper.getMainLooper()).post {
                fallo?.let { Toast.makeText(this, it, Toast.LENGTH_LONG).show() }
                if (rutas.isNotEmpty()) abrirStarSeed()
                finish()
            }
        }, "starseed-abrir-con").start()
    }

    private fun carpeta(): File = File(PuenteNativo.dir(this), CARPETA)

    private fun copiarTodo(i: Intent): List<String> {
        val uris = urisDe(i).distinct().take(MAX_ARCHIVOS)
        if (uris.isEmpty()) {
            val texto = i.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()
            if (i.action != Intent.ACTION_SEND || texto.isNullOrBlank()) return emptyList()
            return listOf(copiar(texto.byteInputStream(), "Texto compartido.txt"))
        }
        return uris.mapNotNull { u ->
            if (!permitido(u)) return@mapNotNull null
            contentResolver.openInputStream(u)?.let { copiar(it, nombreDe(u, i.type)) }
        }
    }

    @Suppress("DEPRECATION")
    private fun urisDe(i: Intent): List<Uri> = when (i.action) {
        Intent.ACTION_VIEW -> listOfNotNull(i.data)
        Intent.ACTION_SEND ->
            listOfNotNull(if (Build.VERSION.SDK_INT >= 33) i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableExtra(Intent.EXTRA_STREAM))
        Intent.ACTION_SEND_MULTIPLE ->
            (if (Build.VERSION.SDK_INT >= 33) i.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java) else i.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM)).orEmpty()
        else -> emptyList()
    }

    /** Otra app no puede usarnos para sacar archivos privados de StarSeed OS: ni por ruta ni por nuestros proveedores. */
    private fun permitido(u: Uri): Boolean = when (u.scheme) {
        ContentResolver.SCHEME_CONTENT -> !u.authority.orEmpty().substringAfter('@').startsWith(packageName)
        ContentResolver.SCHEME_FILE -> {
            val real = u.path?.let { File(it).canonicalPath }.orEmpty()
            real.isNotEmpty() && !real.startsWith("/proc/") && listOfNotNull(applicationInfo.dataDir, filesDir.canonicalFile.parent, createDeviceProtectedStorageContext().dataDir.canonicalPath)
                .none { real == it || real.startsWith("$it/") }
        }
        else -> false
    }

    private fun nombreDe(u: Uri, tipoDelIntent: String?): String {
        val visible = if (u.scheme == ContentResolver.SCHEME_CONTENT) {
            try {
                contentResolver.query(u, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c -> if (c.moveToFirst()) c.getString(0) else null }
            } catch (e: Exception) {
                null
            }
        } else {
            null
        }
        val nombre = limpiar(visible ?: u.lastPathSegment?.substringAfterLast('/').orEmpty())
        if (nombre.contains('.')) return nombre
        val tipo = contentResolver.getType(u) ?: tipoDelIntent
        val ext = tipo?.let { MimeTypeMap.getSingleton().getExtensionFromMimeType(it) }
        return if (ext != null) "$nombre.$ext" else nombre
    }

    private fun limpiar(n: String): String {
        val l = n.map { if (it == '/' || it == '\\' || it.isISOControl()) '_' else it }.joinToString("").trim().trimStart('.')
        return if (l.isEmpty()) "archivo" else if (l.length <= MAX_NOMBRE) l else l.take(MAX_NOMBRE - 12) + l.takeLast(12)
    }

    /** Copia a una carpeta propia; deja siempre sitio libre en el aparato. */
    private fun copiar(entrada: InputStream, nombre: String): String {
        val dir = File(carpeta(), UUID.randomUUID().toString())
        dir.mkdirs()
        val destino = File(dir, nombre)
        try {
            entrada.use { e ->
                destino.outputStream().use { s ->
                    val buf = ByteArray(256 * 1024)
                    var desdeMedida = 0L
                    while (true) {
                        val n = e.read(buf)
                        if (n < 0) break
                        s.write(buf, 0, n)
                        desdeMedida += n
                        if (desdeMedida >= MEDIR_CADA) {
                            desdeMedida = 0
                            if (dir.usableSpace < RESERVA) throw java.io.IOException("sin espacio")
                        }
                    }
                }
            }
        } catch (e: Exception) {
            destino.delete()
            dir.delete()
            throw e
        }
        return destino.absolutePath
    }

    /** Mismo formato que `escribir_buzon` de archivos_abiertos_logica.rs: una ruta por línea, codificada. */
    private fun dejarEnBuzon(rutas: List<String>) {
        val buzon = File(carpeta(), BUZON)
        buzon.mkdirs()
        val nombre = "%020d-%s".format(java.util.Locale.ROOT, System.currentTimeMillis(), UUID.randomUUID())
        val tmp = File(buzon, "$nombre.tmp")
        tmp.writeText(rutas.joinToString("") { codificar(it) + "\n" })
        tmp.renameTo(File(buzon, "$nombre.txt"))
    }

    private fun codificar(r: String): String = buildString {
        for (c in r) if (c == '%' || c == ' ' || c.code < 0x20 || c.code == 0x7f) append("%%%02X".format(java.util.Locale.ROOT, c.code)) else append(c)
    }

    private fun abrirStarSeed() {
        val i = Intent(Intent.ACTION_VIEW, Uri.parse(ENLACE))
            .setClassName(this, "$packageName.MainActivity")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        try {
            startActivity(i)
        } catch (e: Exception) {
            Toast.makeText(this, "Abre StarSeed OS: tu archivo te espera ahí.", Toast.LENGTH_LONG).show()
        }
    }

    companion object {
        const val CARPETA = "abrir-con"
        const val BUZON = "buzon"
        const val ENLACE = "starseed://malla/abrir-con"
        private const val MAX_ARCHIVOS = 50
        private const val MAX_NOMBRE = 120
        private const val MEDIR_CADA = 8L * 1024 * 1024
        private const val RESERVA = 200L * 1024 * 1024
    }
}
