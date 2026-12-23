package cloud.lemonslice.sleepisle

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.Intent
import android.graphics.Bitmap
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.view.WindowInsets
import android.webkit.*
import android.widget.*

class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var bridge: InboxBridge
    private var workers: ServiceWorkerController? = null
    private val header by lazy { assets.open("header.js").bufferedReader().use { it.readText() } }
    private val mealScript by lazy { assets.open("meal.js").bufferedReader().use { it.readText() } }
    private val mealWindow by lazy { MealWindow(this) }
    private var picker: ValueCallback<Array<Uri>>? = null
    private var kind: Kind? = null
    private var networkError = false
    private val mainUrl = Uri.parse(HOME)
    private fun dp(n: Int) = (resources.displayMetrics.density * n).toInt()

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        Batch.io.execute { Batch.prune(applicationContext) }
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            if (Build.VERSION.SDK_INT >= 35) setOnApplyWindowInsetsListener { v, insets ->
                val safe = insets.getInsets(WindowInsets.Type.systemBars() or
                    WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                WindowInsets.CONSUMED
            }
        }
        val loading = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal)
        root.addView(loading, -1, dp(2))
        web = WebView(this)
        root.addView(web, LinearLayout.LayoutParams(-1, 0, 1f))
        setContentView(root)
        bridge = InboxBridge(web) {
            AlertDialog.Builder(this).setMessage("截图暂存失败，请检查网络后重试")
                .setPositiveButton("重试") { _, _ -> web.loadUrl(HOME) }
                .setNegativeButton("取消") { _, _ -> bridge.cancel(); bridge.finished(web.url.orEmpty()) }
                .setCancelable(false).show()
        }
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        workers = try {
            ServiceWorkerController.getInstance()
        } catch (_: UnsupportedOperationException) {
            null // WebView without service workers uses only the regular request callback.
        }
        workers?.setServiceWorkerClient(object : ServiceWorkerClient() {
            override fun shouldInterceptRequest(req: WebResourceRequest): WebResourceResponse? =
                if (req.method == "GET") bridge.intercept(req.url.toString()) else null
        })
        web.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val uri = req.url
                if (uri.toString().startsWith(HOME + ".android-action/")) {
                    if (req.isForMainFrame && req.hasGesture() && onToolPage()) {
                        handleAction(uri.toString().removePrefix(HOME + ".android-action/"))
                    }
                    return true
                }
                if (uri.scheme == "https" && uri.authority == mainUrl.authority) return false
                if (req.isForMainFrame && uri.scheme == "https") {
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                }
                return true
            }
            override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? {
                if (req.method != "GET" || req.isForMainFrame) return null
                return bridge.intercept(req.url.toString())
            }
            override fun onPageStarted(view: WebView, url: String, icon: Bitmap?) {
                mealWindow.close()
                networkError = false
                bridge.started()
            }
            override fun onPageCommitVisible(view: WebView, url: String) {
                updateHeader()
            }
            override fun onReceivedError(view: WebView, req: WebResourceRequest, error: WebResourceError) {
                if (req.isForMainFrame) retryNetwork()
            }
            override fun onReceivedHttpError(view: WebView, req: WebResourceRequest, response: WebResourceResponse) {
                if (req.isForMainFrame && response.statusCode >= 400) retryNetwork()
            }
            override fun onPageFinished(view: WebView, url: String) {
                CookieManager.getInstance().flush()
                if (!networkError) {
                    updateHeader()
                    bridge.finished(url)
                }
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView, value: Int) {
                loading.progress = value
                loading.visibility = if (value == 100) View.INVISIBLE else View.VISIBLE
            }
            override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                if (view.url?.substringBefore('?')?.substringBefore('#') != HOME) return false
                picker?.onReceiveValue(null)
                picker = callback
                kind = null
                choose(params.mode == FileChooserParams.MODE_OPEN_MULTIPLE, params.acceptTypes.any { it.contains("json") })
                return true
            }
        }
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(0) { back() }
        kind = Kind.entries.find { it.code == state?.getString("kind") }
        web.loadUrl(HOME)
    }

    private fun retryNetwork() {
        if (networkError || isFinishing || isDestroyed) return
        networkError = true
        AlertDialog.Builder(this).setMessage("暂时无法连接眠岛研究所")
            .setPositiveButton("重新连接") { _, _ -> web.loadUrl(HOME) }
            .setNegativeButton("关闭") { _, _ -> finish() }.show()
    }

    override fun onSaveInstanceState(state: Bundle) {
        state.putString("kind", kind?.code)
        super.onSaveInstanceState(state)
    }

    private fun choose(multiple: Boolean, json: Boolean) {
        val pick = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = if (json) "application/json" else "image/*"
            if (!json) putExtra(Intent.EXTRA_MIME_TYPES, arrayOf("image/jpeg", "image/png"))
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, multiple)
        }
        runCatching { startActivityForResult(pick, PICK) }.onFailure {
            picker?.onReceiveValue(null)
            picker = null
            hint("无法打开系统文件选择器")
        }
    }

    private fun enableBall() {
        AlertDialog.Builder(this).setTitle("悬浮截屏识别")
            .setMessage("建议只共享游戏窗口。点「宝可梦」后可继续截图，点「识别」一起提交。食材和菜谱截图后直接识别。\n\n可从通知随时停止。")
            .setNegativeButton("取消", null).setPositiveButton("继续") { _, _ ->
                if (Settings.canDrawOverlays(this)) requestCapture()
                else runCatching {
                    startActivityForResult(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                        Uri.parse("package:$packageName")), OVERLAY)
                }.onFailure { hint("请在系统设置中允许眠岛显示悬浮窗") }
            }.show()
    }

    private fun requestCapture() {
        if (!Settings.canDrawOverlays(this)) {
            hint("开启悬浮球需要允许显示在其他应用上层")
            return
        }
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), NOTIFY)
        } else consent()
    }

    private fun consent() {
        val manager = getSystemService(MediaProjectionManager::class.java)
        runCatching { startActivityForResult(manager.createScreenCaptureIntent(), CAPTURE) }
            .onFailure { hint("当前设备不支持系统截屏授权") }
    }

    override fun onRequestPermissionsResult(request: Int, permissions: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(request, permissions, results)
        if (request == NOTIFY) consent()
    }

    @Deprecated("System activity result callback")
    override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        super.onActivityResult(request, result, data)
        when (request) {
            OVERLAY -> requestCapture()
            MEAL_OVERLAY -> if (Settings.canDrawOverlays(this)) openMeal()
                else hint("请允许眠岛显示悬浮窗")
            CAPTURE -> if (result == RESULT_OK && data != null) {
                runCatching {
                    startForegroundService(Intent(this, CaptureService::class.java).putExtra("grant", data))
                }.onFailure { hint("截屏服务启动失败，请重新授权") }
            }
            PICK -> {
                val images = if (result == RESULT_OK) runCatching { data?.images() }.getOrNull() else null
                picker?.onReceiveValue(images?.toTypedArray())
                picker = null
                val selected = kind
                kind = null
                if (images != null && selected != null) Batch.io.execute {
                    val received = runCatching { Batch.receive(applicationContext, selected, images) }
                    runOnUiThread {
                        if (!isDestroyed) received.onSuccess { showInbox() }.onFailure {
                            hint(if (it is IllegalArgumentException) it.message ?: "格式不支持" else "截图读取失败")
                        }
                    }
                }
            }
        }
    }

    private fun onToolPage() = web.url?.substringBefore('?')?.substringBefore('#') == HOME

    private fun updateHeader() {
        if (onToolPage()) {
            web.evaluateJavascript("($header)({home:'$HOME',running:${CaptureService.running}})", null)
        }
    }

    private fun handleAction(action: String) {
        when (action) {
            "meal" -> if (Settings.canDrawOverlays(this)) openMeal() else runCatching {
                startActivityForResult(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")), MEAL_OVERLAY)
            }.onFailure { hint("请在系统设置中允许眠岛显示悬浮窗") }
            "import" -> AlertDialog.Builder(this).setTitle("导入截图")
                .setItems(Kind.entries.map { it.label }.toTypedArray()) { _, i ->
                    kind = Kind.entries[i]
                    choose(true, false)
                }.show()
            "ball" -> if (CaptureService.running) {
                stopService(Intent(this, CaptureService::class.java))
            } else enableBall()
        }
    }

    private fun openMeal() {
        if (!onToolPage()) return
        web.evaluateJavascript("($mealScript)('$HOME')") { json ->
            if (!isDestroyed && !isFinishing && onToolPage()) {
                runCatching { mealWindow.show(MealCard.parse(json)) }
                    .onFailure { hint("无法显示配餐，请重新规划后再试") }
            }
        }
    }

    override fun onConfigurationChanged(config: android.content.res.Configuration) {
        super.onConfigurationChanged(config)
        mealWindow.fit()
    }

    override fun onRestart() {
        super.onRestart()
        mealWindow.close()
    }

    private fun showInbox() {
        if (web.url?.substringBefore('?')?.substringBefore('#') != HOME) web.loadUrl(HOME)
        else bridge.deliver()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        showInbox()
    }

    override fun onResume() {
        super.onResume()
        CaptureService.onRunningChanged = ::updateHeader
        if (::web.isInitialized) {
            updateHeader()
            bridge.deliver()
        }
    }

    override fun onPause() {
        CaptureService.onRunningChanged = null
        super.onPause()
    }

    // API 33+ uses the platform OnBackInvokedDispatcher registered in onCreate.
    @SuppressLint("GestureBackNavigation")
    @Deprecated("Pre-Android 13 back callback")
    override fun onBackPressed() = back()

    private fun back() {
        web.evaluateJavascript("""(() => {
            const open = Array.from(document.querySelectorAll('dialog[open]')).pop();
            if (!open) {
                const more = document.querySelector('#appActions [aria-expanded="true"]');
                if (more) more.click();
                return !!more;
            }
            const close = open.querySelector('[data-dialog-close]');
            if (close) close.click(); else open.close();
            return true;
        })()""") { closed ->
            if (closed != "true") {
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        }
    }

    override fun onDestroy() {
        mealWindow.close()
        picker?.onReceiveValue(null)
        workers?.setServiceWorkerClient(null)
        bridge.cancel()
        web.destroy()
        super.onDestroy()
    }

    companion object {
        private const val PICK = 10
        private const val OVERLAY = 11
        private const val NOTIFY = 12
        private const val CAPTURE = 13
        private const val MEAL_OVERLAY = 14
    }
}
