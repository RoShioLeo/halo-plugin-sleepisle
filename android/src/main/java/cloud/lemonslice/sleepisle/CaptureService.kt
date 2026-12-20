package cloud.lemonslice.sleepisle

import android.app.*
import android.content.Intent
import android.content.pm.ServiceInfo
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.*
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.WindowManager
import kotlin.math.max
import kotlin.math.roundToInt

class CaptureService : Service() {
    companion object {
        var running = false
            private set(value) {
                field = value
                onRunningChanged?.invoke()
            }
        var onRunningChanged: (() -> Unit)? = null
        private const val CHANNEL = "capture"
        private const val NOTICE = 1
    }

    private val handler = Handler(Looper.getMainLooper())
    private val notifications by lazy { getSystemService(NotificationManager::class.java) }
    private var ball: FloatingBall? = null
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var width = 0
    private var height = 0
    private var request: Kind? = null
    private val dpi get() = resources.displayMetrics.densityDpi
    private val callback = object : MediaProjection.Callback() {
        override fun onStop() = stopSelf()
        override fun onCapturedContentResize(w: Int, h: Int) = resize(w, h)
    }

    private fun notification(message: String): Notification {
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), flags)
        val stop = PendingIntent.getService(this, 1, Intent(this, CaptureService::class.java).setAction("stop"), flags)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_capture)
            .setContentTitle("眠岛 · 截屏识别")
            .setContentText(message)
            .setOngoing(true).setOnlyAlertOnce(true)
            .setContentIntent(open)
            .addAction(Notification.Action.Builder(null, "停止", stop).build())
            .build()
    }

    override fun onBind(intent: Intent?) = null

    @Suppress("DEPRECATION")
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == "stop" || intent == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (running) return START_NOT_STICKY
        try {
            notifications.createNotificationChannel(NotificationChannel(CHANNEL, "悬浮截屏", NotificationManager.IMPORTANCE_LOW))
            val notification = notification("点悬浮球选择要识别的内容")
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTICE, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
            } else startForeground(NOTICE, notification)
            check(Settings.canDrawOverlays(this))
            val grant = requireNotNull(intent.getParcelableExtra<Intent>("grant"))
            val session = checkNotNull(getSystemService(MediaProjectionManager::class.java)
                .getMediaProjection(Activity.RESULT_OK, grant))
            projection = session
            session.registerCallback(callback, handler)
            screenSize()
            // One virtual display per consent. Leave its surface detached between explicit requests.
            display = checkNotNull(session.createVirtualDisplay("SleepIsle", width, height, dpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, null, null, handler))
            ball = FloatingBall(this, ::capture) { stopSelf() }
            ball?.show()
            running = true
        } catch (_: Exception) {
            hint("无法启动悬浮截屏，请检查悬浮窗权限和系统共享授权")
            stopSelf()
        }
        return START_NOT_STICKY
    }

    @Suppress("DEPRECATION")
    private fun screenSize() {
        val wm = getSystemService(WindowManager::class.java)
        if (Build.VERSION.SDK_INT >= 30) {
            val bounds = wm.maximumWindowMetrics.bounds
            resize(bounds.width(), bounds.height())
        } else {
            val metrics = DisplayMetrics()
            wm.defaultDisplay.getRealMetrics(metrics)
            resize(metrics.widthPixels, metrics.heightPixels)
        }
    }

    override fun onConfigurationChanged(config: Configuration) {
        super.onConfigurationChanged(config)
        ball?.fit()
        if (Build.VERSION.SDK_INT < 34) screenSize()
    }

    private fun resize(w: Int, h: Int) {
        if (w <= 0 || h <= 0) return
        val scale = minOf(1.0, 2560.0 / max(w, h))
        val x = max(1, (w * scale).roundToInt())
        val y = max(1, (h * scale).roundToInt())
        if (width == x && height == y) return
        width = x
        height = y
        val pending = reader != null
        detach()
        try {
            display?.resize(width, height, dpi)
            if (pending) attach()
        } catch (_: Exception) { stopSelf() }
    }

    private val timeout = Runnable {
        detach()
        request = null
        hint("没有收到画面，请确认游戏窗口可见后重试")
        ball?.show()
    }

    private fun capture(kind: Kind) {
        if (request != null || !running) return
        request = kind
        // Let the overlay disappear from the compositor before requesting a fresh frame.
        handler.postDelayed({
            runCatching { attach() }.onFailure { timeout.run() }
        }, 300)
    }

    private fun attach() {
        val source = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 2)
        reader = source
        source.setOnImageAvailableListener({ current ->
            if (reader !== current) return@setOnImageAvailableListener
            val kind = request ?: return@setOnImageAvailableListener
            val image = current.acquireLatestImage() ?: return@setOnImageAvailableListener
            handler.removeCallbacks(timeout)
            reader = null
            current.setOnImageAvailableListener(null, null)
            runCatching { display?.surface = null }
            Batch.io.execute {
                val result = runCatching {
                    val bitmap = try { image.use { pixels(it) } } finally { current.close() }
                    try {
                        Batch.screenshot(applicationContext, kind, bitmap)
                    } finally { bitmap.recycle() }
                }
                handler.post {
                    if (ball == null) return@post
                    request = null
                    ball?.show()
                    if (result.isFailure) hint("截图处理失败，请重新截取")
                    else {
                        notifications.notify(NOTICE, notification("截图已就绪，点此返回眠岛"))
                        // Allow Android to see the visible overlay before attempting the return.
                        handler.postDelayed({
                            runCatching { openInbox() }.onFailure { hint("请返回眠岛识别") }
                        }, 150)
                    }
                }
            }
        }, handler)
        checkNotNull(display).surface = source.surface
        handler.postDelayed(timeout, 5000)
    }

    private fun pixels(image: Image): Bitmap {
        val plane = image.planes.first()
        check(plane.pixelStride == 4)
        val stride = plane.rowStride / plane.pixelStride
        val bitmap = Bitmap.createBitmap(image.width, image.height, Bitmap.Config.ARGB_8888)
        val buffer = plane.buffer
        if (stride == image.width) bitmap.copyPixelsFromBuffer(buffer)
        else {
            // ImageReader can omit padding on the final row. Copy only the visible pixels.
            val row = java.nio.ByteBuffer.allocate(image.width * 4)
            val line = Bitmap.createBitmap(image.width, 1, Bitmap.Config.ARGB_8888)
            val canvas = android.graphics.Canvas(bitmap)
            for (y in 0 until image.height) {
                val start = y * plane.rowStride
                buffer.limit(start + image.width * 4)
                buffer.position(start)
                row.clear()
                row.put(buffer)
                row.flip()
                line.copyPixelsFromBuffer(row)
                canvas.drawBitmap(line, 0f, y.toFloat(), null)
            }
            line.recycle()
        }
        return bitmap
    }

    private fun detach() {
        handler.removeCallbacks(timeout)
        runCatching { display?.surface = null }
        reader?.close()
        reader = null
    }

    override fun onDestroy() {
        running = false
        handler.removeCallbacksAndMessages(null)
        runCatching { ball?.remove() }
        ball = null
        detach()
        display?.release()
        projection?.unregisterCallback(callback)
        projection?.stop()
        stopForeground(STOP_FOREGROUND_REMOVE)
        super.onDestroy()
    }
}
