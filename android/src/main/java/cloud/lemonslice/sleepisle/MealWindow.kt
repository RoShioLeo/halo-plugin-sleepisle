package cloud.lemonslice.sleepisle

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.view.*
import android.widget.*
import org.json.JSONObject
import java.lang.ref.WeakReference
import kotlin.math.abs

data class MealIngredient(val icon: String, val name: String, val count: Int)

data class MealCard(val title: String, val total: Int, val rows: List<MealIngredient>) {
    companion object {
        private val iconPattern = Regex("[a-z0-9_-]+\\.png")
        fun parse(json: String): MealCard {
            val data = JSONObject(json)
            val title = data.getString("title")
            val total = data.getInt("total")
            val list = data.getJSONArray("rows")
            require(title.length in 1..64 && total in 1..2000 && list.length() in 1..32)
            val rows = List(list.length()) { index ->
                val item = list.getJSONObject(index)
                val row = MealIngredient(item.getString("icon"), item.getString("name"), item.getInt("count"))
                require(iconPattern.matches(row.icon) && row.count in 1..total && row.name.length in 1..48)
                row
            }
            require(rows.sumOf { it.count } == total && rows.distinctBy { it.icon }.size == rows.size)
            return MealCard(title, total, rows)
        }
    }
}

// A read-only snapshot owned by the activity. No projection or archive access.
class MealWindow(private val context: Context) {
    companion object {
        private var visible: WeakReference<View>? = null
        fun hideForCapture(hidden: Boolean) {
            visible?.get()?.visibility = if (hidden) View.INVISIBLE else View.VISIBLE
        }
    }

    private val wm = context.getSystemService(WindowManager::class.java)
    private val metrics get() = context.resources.displayMetrics
    private fun dp(n: Int) = (n * metrics.density).toInt()
    private val ink = Color.rgb(32, 66, 55)
    private val layout = WindowManager.LayoutParams(
        dp(220), -2, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
        WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,
        PixelFormat.TRANSLUCENT
    ).apply {
        gravity = Gravity.TOP or Gravity.START
        x = dp(12)
        y = dp(96)
        setTitle("眠岛配餐")
    }
    private var panel: LinearLayout? = null
    private fun label(value: String, size: Float) = TextView(context).apply {
        text = value
        textSize = size
        setTextColor(ink)
        gravity = Gravity.CENTER_VERTICAL
    }

    private fun ingredient(row: MealIngredient) = LinearLayout(context).apply {
        gravity = Gravity.CENTER
        contentDescription = "${row.name} ${row.count} 份"
        val bitmap = context.assets.open("ingredients/"+row.icon).use { BitmapFactory.decodeStream(it) }
        addView(ImageView(context).apply { setImageBitmap(checkNotNull(bitmap)) }, dp(30), dp(30))
        addView(label("×"+row.count, 15f).apply { setPadding(dp(4), 0, 0, 0) })
    }

    fun show(card: MealCard) {
        close()
        val root = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            elevation = dp(4).toFloat()
            background = GradientDrawable().apply {
                setColor(Color.WHITE)
                cornerRadius = dp(16).toFloat()
                setStroke(dp(1), Color.rgb(218, 231, 223))
            }
        }
        val heading = LinearLayout(context).apply { gravity = Gravity.CENTER_VERTICAL }
        val title = label(card.title, 14f).apply {
            setPadding(dp(12), dp(4), 0, dp(4))
            minHeight = dp(44)
            setTypeface(typeface, android.graphics.Typeface.BOLD)
        }
        heading.addView(title, LinearLayout.LayoutParams(0,-2,1f))
        heading.addView(label("×", 23f).apply {
            gravity = Gravity.CENTER
            contentDescription = "关闭配餐浮窗"
            setOnClickListener { close() }
        }, dp(44), dp(44))
        root.addView(heading, -1, -2)
        val rows = LinearLayout(context).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(6), 0, dp(6), dp(8))
            card.rows.chunked(2).forEach { line ->
                val pair = LinearLayout(context)
                repeat(2) { i ->
                    val cell = line.getOrNull(i)?.let { ingredient(it) } ?: Space(context)
                    pair.addView(cell, LinearLayout.LayoutParams(0,dp(40),1f))
                }
                addView(pair, -1, -2)
            }
        }
        val body = ScrollView(context).apply { addView(rows) }
        root.addView(body, LinearLayout.LayoutParams(-1,-2,1f))
        fun toggle() {
            val expanded = body.visibility == View.VISIBLE
            body.visibility = if (expanded) View.GONE else View.VISIBLE
            title.text = if (expanded) "配餐 · "+card.total else card.title
            title.contentDescription = if (expanded) "展开配餐" else card.title+"，收起配餐"
            fit()
        }
        title.contentDescription = card.title+"，收起配餐"
        title.setOnClickListener { toggle() }
        draggable(title)
        panel = root
        fit()
        wm.addView(root, layout)
        visible = WeakReference(root)
    }

    @SuppressLint("ClickableViewAccessibility")
    private fun draggable(handle: View) {
        var x = 0f
        var y = 0f
        var moved = false
        val threshold = ViewConfiguration.get(context).scaledTouchSlop
        handle.setOnTouchListener { view, event ->
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> {
                    x = event.rawX - layout.x
                    y = event.rawY - layout.y
                    moved = false
                }
                MotionEvent.ACTION_MOVE -> {
                    val left = (event.rawX - x).toInt()
                    val top = (event.rawY - y).toInt()
                    if (abs(left-layout.x)+abs(top-layout.y)>threshold) moved = true
                    if (moved) {
                        layout.x = left
                        layout.y = top
                        fit()
                    }
                }
                MotionEvent.ACTION_UP -> if (!moved) view.performClick()
            }
            true
        }
    }

    fun fit() {
        val root = panel ?: return
        val limit = maxOf(dp(88), metrics.heightPixels - dp(96))
        layout.width = minOf(metrics.widthPixels, dp(if (root.getChildAt(1).visibility == View.GONE) 138 else 220))
        root.measure(View.MeasureSpec.makeMeasureSpec(layout.width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(limit, View.MeasureSpec.AT_MOST))
        layout.height = root.measuredHeight
        layout.x = layout.x.coerceIn(0, metrics.widthPixels-layout.width)
        layout.y = layout.y.coerceIn(0, limit-layout.height)
        if (root.parent != null) runCatching { wm.updateViewLayout(root, layout) }.onFailure { close() }
    }

    fun close() {
        val root = panel ?: return
        if (visible?.get() === root) visible = null
        if (root.parent != null) runCatching { wm.removeViewImmediate(root) }
        panel = null
    }
}
