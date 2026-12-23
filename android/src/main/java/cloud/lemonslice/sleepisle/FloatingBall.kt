package cloud.lemonslice.sleepisle

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.view.*
import android.widget.Button
import android.widget.ImageButton
import android.widget.LinearLayout
import kotlin.math.abs

class FloatingBall(
    private val context: Context,
    private val capture: (Kind) -> Unit,
    private val stop: () -> Unit,
    private val submit: () -> Unit = {},
    private val undo: () -> Unit = {},
    private val cancel: () -> Unit = {}
) {
    private val windows = context.getSystemService(WindowManager::class.java)
    private val metrics get() = context.resources.displayMetrics
    private fun dp(value: Int) = (value * metrics.density).toInt()
    private val diameter = dp(52)
    private val layout = WindowManager.LayoutParams(
        diameter, diameter, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
        PixelFormat.TRANSLUCENT
    ).apply {
        gravity = Gravity.TOP or Gravity.START
        x = metrics.widthPixels - diameter - dp(12)
        y = metrics.heightPixels / 3
        setTitle("眠岛悬浮球")
    }
    private val root = LinearLayout(context).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        background = GradientDrawable().apply {
            setColor(Color.WHITE)
            cornerRadius = diameter / 2f
            setStroke(dp(1), Color.rgb(223, 234, 226))
        }
        elevation = dp(5).toFloat()
    }
    private var expanded = false
    private var savedX = layout.x
    private var savedY = layout.y

    @SuppressLint("ClickableViewAccessibility")
    private val ball = ImageButton(context).apply {
        setImageResource(R.drawable.sleepisle)
        scaleType = android.widget.ImageView.ScaleType.FIT_CENTER
        background = null
        contentDescription = "展开截屏识别"
        setPadding(dp(8), dp(8), dp(8), dp(8))
        setOnClickListener { expand(!expanded) }
        var downX = 0f
        var downY = 0f
        var startX = 0
        var startY = 0
        var moved = false
        val threshold = ViewConfiguration.get(context).scaledTouchSlop
        setOnTouchListener { v, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    downX = event.rawX
                    downY = event.rawY
                    startX = layout.x
                    startY = layout.y
                    moved = false
                }
                MotionEvent.ACTION_MOVE -> if (!expanded) {
                    val dx = event.rawX - downX
                    val dy = event.rawY - downY
                    if (abs(dx) + abs(dy) > threshold) moved = true
                    if (moved) {
                        layout.x = startX + dx.toInt()
                        layout.y = startY + dy.toInt()
                        fit()
                    }
                }
                MotionEvent.ACTION_UP -> if (!moved) v.performClick()
            }
            true
        }
    }
    private val menu = LinearLayout(context).apply { orientation = LinearLayout.VERTICAL }

    init {
        root.addView(ball, diameter, diameter)
        menu.visibility = View.GONE
        root.addView(menu, -1, -2)
        updateBatch(0)
    }

    fun updateBatch(count: Int) {
        menu.removeAllViews()
        fun item(label: String, action: () -> Unit) {
            menu.addView(Button(context, null, android.R.attr.borderlessButtonStyle).apply {
                text = label
                textSize = 14f
                setTextColor(Color.rgb(54, 94, 80))
                setOnClickListener { action() }
            }, -1, dp(48))
        }
        fun take(kind: Kind) {
            root.visibility = View.INVISIBLE
            expand(false)
            capture(kind)
        }
        if (count > 0) {
            if (count < Kind.Pokemon.max) item("再截一张") { take(Kind.Pokemon) }
            item("识别 $count 张") { submit() }
            item("撤销上张") { undo() }
            item("取消本批") { cancel() }
        } else {
            Kind.entries.forEach { kind -> item(kind.label) { take(kind) } }
            item("停止") { stop() }
        }
        if (count > 0 || expanded) expand(count > 0)
    }

    fun show() {
        if (root.parent == null) windows.addView(root, layout)
        root.visibility = View.VISIBLE
        fit()
    }

    private fun expand(open: Boolean) {
        if (open && !expanded) {
            savedX = layout.x
            savedY = layout.y
        }
        expanded = open
        menu.visibility = if (open) View.VISIBLE else View.GONE
        ball.contentDescription = if (open) "收起" else "展开截屏识别"
        layout.width = if (open) dp(116) else diameter
        layout.height = if (open) diameter + dp(48) * menu.childCount + dp(8) else diameter
        layout.x = savedX + (diameter - layout.width) / 2
        layout.y = savedY
        fit()
    }

    fun fit() {
        layout.x = layout.x.coerceIn(0, (metrics.widthPixels - layout.width).coerceAtLeast(0))
        layout.y = layout.y.coerceIn(0, (metrics.heightPixels - layout.height - dp(48)).coerceAtLeast(0))
        if (root.parent != null) runCatching { windows.updateViewLayout(root, layout) }.onFailure { stop() }
    }

    fun remove() {
        if (root.parent != null) windows.removeViewImmediate(root)
    }
}
