package cloud.lemonslice.sleepisle

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Bundle
import android.webkit.WebResourceResponse
import android.widget.TextView
import android.widget.Toast
import java.io.File
import java.io.InputStream
import java.util.UUID
import java.util.concurrent.Executors

const val HOME = "https://www.lemonslice.cloud/tools/sleepisle/"
private const val MIB = 1024 * 1024

enum class Kind(val code: String, val label: String, val max: Int = 6) {
    Pokemon("pokemon-batch", "宝可梦", 30),
    Inventory("inventory", "食材"),
    Recipes("recipes", "菜谱")
}

fun Context.hint(message: String) = Toast.makeText(this, message, Toast.LENGTH_SHORT).show()

@Suppress("DEPRECATION")
fun Intent.images(): List<Uri> {
    val streams = when (action) {
        Intent.ACTION_SEND -> listOfNotNull(getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
        Intent.ACTION_SEND_MULTIPLE -> getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
        else -> emptyList()
    }
    val clip = clipData
    val items = when {
        streams.isNotEmpty() -> streams
        clip != null -> (0 until clip.itemCount).mapNotNull { clip.getItemAt(it).uri }
        else -> listOfNotNull(data)
    }
    require(items.isNotEmpty() && items.all { it.scheme == "content" && !it.authority.isNullOrBlank() })
    return items
}

// Use application-private files, never shared storage or paths supplied by another app.
class Batch private constructor(
    val kind: Kind, val capture: Boolean, private val dir: File
) {
    val token = dir.name
    val count get() = types.size
    private val types = mutableListOf<String>()
    private val prefix = HOME + ".android/$token/"

    fun response(url: String): WebResourceResponse? {
        if (!url.startsWith(prefix)) return null
        val index = url.removePrefix(prefix).toIntOrNull() ?: return null
        val type = types.getOrNull(index) ?: return null
        val stream = runCatching { File(dir, index.toString()).inputStream() }.getOrNull() ?: return null
        return WebResourceResponse(type, null, 200, "OK",
            mapOf("Cache-Control" to "no-store", "X-Content-Type-Options" to "nosniff"), stream)
    }

    private fun append(input: InputStream): Long {
        val file = File(dir, count.toString())
        file.outputStream().use { out ->
            val buffer = ByteArray(32 * 1024)
            var total = 0
            while (true) {
                val n = input.read(buffer)
                if (n < 0) break
                total += n
                require(total <= 5 * MIB) { "每张截图不能超过 5 MiB" }
                out.write(buffer, 0, n)
            }
        }
        val meta = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, meta)
        require(meta.outWidth > 0 && meta.outHeight > 0 && meta.outMimeType in setOf("image/png", "image/jpeg")) {
            "请选择 PNG 或 JPEG 截图"
        }
        types.add(meta.outMimeType)
        return file.length()
    }

    fun discard() { dir.deleteRecursively() }

    fun addFrame(bitmap: Bitmap) {
        check(capture && dir.exists() && !expired(dir)) { "截图已过期，请重新截取" }
        require(count < kind.max) { "最多截取 ${kind.max} 张" }
        val file = File(dir, count.toString())
        val limit = if (kind == Kind.Pokemon) 50 else 10
        val available = limit * MIB - types.indices.sumOf { File(dir, it.toString()).length() }
        try {
            for (quality in listOf(95, 86, 75)) {
                file.outputStream().use { check(bitmap.compress(Bitmap.CompressFormat.JPEG, quality, it)) }
                if (file.length() in 1..minOf(5L * MIB, available)) break
            }
            require(file.length() in 1..5L * MIB) { "单张截图不能超过 5 MiB" }
            require(file.length() <= available) { "截图合计不能超过 $limit MiB，请先识别当前批次" }
            types.add("image/jpeg")
        } catch (e: Exception) {
            file.delete()
            throw e
        }
    }

    fun undoFrame() {
        check(capture && count > 0)
        val index = types.lastIndex
        File(dir, index.toString()).delete()
        types.removeAt(index)
    }

    fun submit() {
        check(count > 0 && dir.exists() && !expired(dir))
        while (waiting.size >= 3) waiting.poll()?.discard()
        waiting.add(this)
    }

    companion object {
        val io = Executors.newSingleThreadExecutor()
        // Only the app can enqueue batches. Exported launcher intents carry no file paths or auto-run flag.
        private val waiting = java.util.concurrent.ConcurrentLinkedQueue<Batch>()
        fun next(): Batch? {
            while (true) {
                val batch = waiting.poll() ?: return null
                if (batch.dir.exists() && !expired(batch.dir)) return batch
                batch.discard()
            }
        }
        private fun expired(dir: File) = System.currentTimeMillis() - dir.lastModified() !in 0L..1_200_000L
        fun prune(context: Context) {
            File(context.cacheDir, "incoming").listFiles()?.filter(::expired)?.forEach { it.deleteRecursively() }
        }
        private fun create(context: Context, kind: Kind, capture: Boolean): Batch {
            prune(context)
            val dir = File(context.cacheDir, "incoming/" + UUID.randomUUID())
            check(dir.mkdirs())
            return Batch(kind, capture, dir)
        }
        fun startCapture(context: Context, kind: Kind) = create(context, kind, true)
        private fun enqueue(context: Context, kind: Kind, capture: Boolean, write: Batch.() -> Unit) {
            val batch = create(context, kind, capture)
            try {
                batch.write()
                batch.submit()
            } catch (e: Exception) {
                batch.discard()
                throw e
            }
        }
        fun receive(context: Context, kind: Kind, images: List<Uri>) {
            require(images.size in 1..kind.max) { "最多选择 ${kind.max} 张截图" }
            val max = if (kind == Kind.Pokemon) 50 else 10
            enqueue(context, kind, false) {
                var total = 0L
                for (uri in images) {
                    val input = context.contentResolver.openInputStream(uri) ?: error("missing image")
                    total += input.use { append(it) }
                    require(total <= max * MIB) { "截图合计不能超过 $max MiB" }
                }
            }
        }
        fun screenshot(context: Context, kind: Kind, bitmap: Bitmap) {
            enqueue(context, kind, true) { addFrame(bitmap) }
        }
    }
}

fun Context.openInbox() {
    startActivity(Intent(this, MainActivity::class.java)
        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP))
}

class ShareActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val kind = Kind.entries.find { it.name == intent.component?.shortClassName?.substringAfterLast('.') }
        val images = runCatching { intent.images() }.getOrNull()
        if (kind == null || images == null || intent.action !in setOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)) {
            hint("未收到可读取的截图")
            finish()
            return
        }
        setContentView(TextView(this).apply {
            text = getString(R.string.receiving, kind.label)
            setPadding(60, 50, 60, 50)
        })
        Batch.io.execute {
            val result = runCatching { Batch.receive(applicationContext, kind, images) }
            runOnUiThread {
                if (!isFinishing && !isDestroyed) {
                    result.onSuccess { openInbox() }.onFailure {
                        hint(if (it is IllegalArgumentException) it.message ?: "截图格式有误" else "无法读取截图，请从相册重新分享")
                    }
                    finish()
                }
            }
        }
    }
}
