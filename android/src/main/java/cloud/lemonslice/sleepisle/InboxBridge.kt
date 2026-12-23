package cloud.lemonslice.sleepisle

import android.webkit.WebView
import org.json.JSONObject
import java.util.UUID

/** Transfer through the existing web share inbox, restricted to the main SleepIsle document. */
class InboxBridge(private val web: WebView, private val failure: () -> Unit) {
    private val importer = web.context.assets.open("import.js").bufferedReader().use { it.readText() }
    private val recognizer = web.context.assets.open("recognize.js").bufferedReader().use { it.readText() }
    @Volatile private var active: Batch? = null
    private var inFlight = false
    private var ready = false
    private var generation = 0
    private var recognize: Pair<String, Kind>? = null

    fun intercept(url: String) = active?.response(url)
    fun started() {
        ready = false
        inFlight = false
        generation++
    }

    fun finished(url: String) {
        if (web.url != url || url.substringBefore('?').substringBefore('#') != HOME) return
        ready = true
        recognize?.let { (id, kind) ->
            recognize = null
            val args = JSONObject().put("home", HOME).put("id", id).put("kind", kind.code)
            web.evaluateJavascript("($recognizer)($args)", null)
        }
        deliver()
    }

    fun deliver() {
        if (inFlight) return
        val batch = active ?: Batch.next()?.also { active = it } ?: return
        if (!ready) return
        inFlight = true
        val epoch = generation
        val args = JSONObject().put("home", HOME).put("token", batch.token)
            .put("kind", batch.kind.code).put("count", batch.count)
        web.evaluateJavascript("($importer)($args)") { ok ->
            if (epoch == generation && active === batch) {
                if (ok == "true") poll(epoch, batch, 0) else fail()
            }
        }
    }

    private fun poll(epoch: Int, batch: Batch, attempt: Int) {
        if (epoch != generation || active !== batch) return
        web.evaluateJavascript("window['sleepIsle_${batch.token}']") { value ->
            if (epoch != generation || active !== batch) return@evaluateJavascript
            val id = value?.trim('"')
            when {
                id == "pending" && attempt < 300 ->
                    web.postDelayed({ poll(epoch, batch, attempt + 1) }, 100)
                id != null && runCatching { UUID.fromString(id).toString() == id }.getOrDefault(false) -> {
                    active = null
                    batch.discard()
                    if (batch.capture) recognize = id to batch.kind
                    started()
                    web.loadUrl(HOME + "?share=" + id)
                }
                else -> fail()
            }
        }
    }
    private fun fail() {
        inFlight = false
        failure()
    }
    fun cancel() {
        started()
        active?.discard()
        active = null
        recognize = null
    }
}
