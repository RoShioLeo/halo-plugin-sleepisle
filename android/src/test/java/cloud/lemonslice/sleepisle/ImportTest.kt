package cloud.lemonslice.sleepisle

import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class ImportTest {
    private val app get() = RuntimeEnvironment.getApplication()
    private val first = Uri.parse("content://gallery/12")
    private val second = Uri.parse("content://gallery/16")

    @Test fun threeTargetsForBothShareActions() {
        for (action in listOf(Intent.ACTION_SEND, Intent.ACTION_SEND_MULTIPLE)) {
            val query = Intent(action).setType("image/png").setPackage(app.packageName)
            val activities = app.packageManager.queryIntentActivities(query, PackageManager.MATCH_DEFAULT_ONLY)
            val names = activities.map { it.activityInfo.name.substringAfterLast('.') }.toSet()
            assertEquals(Kind.entries.map { it.name }.toSet(), names)
            assertTrue(activities.all { it.activityInfo.exported && it.activityInfo.targetActivity == ShareActivity::class.java.name })
        }
    }

    @Test fun preservesOrderWithoutDuplicatingClipData() {
        val intent = Intent(Intent.ACTION_SEND_MULTIPLE)
            .putParcelableArrayListExtra(Intent.EXTRA_STREAM, arrayListOf(second, first))
        intent.clipData = ClipData.newRawUri("duplicate", first)
        assertEquals(listOf(second, first), intent.images())
        assertEquals(listOf(first), Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM, first).images())
        assertEquals(listOf(first), Intent().apply { clipData = intent.clipData }.images())
    }

    @Test fun rejectsUntrustedSourcesAndOversizedBatches() {
        listOf("file:///data/user/0/private", "https://example.org/test", "content:/missing").forEach {
            assertThrows(IllegalArgumentException::class.java) { Intent().setData(Uri.parse(it)).images() }
        }
        for (kind in Kind.entries) {
            assertThrows(IllegalArgumentException::class.java) { Batch.receive(app, kind, List(kind.max + 1) { first }) }
        }
        assertNull(Batch.next())
    }

    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    @Test fun threeDestinationsRemainDistinctWhenReceivingAFile() {
        val png = app.resources.openRawResource(R.drawable.sleepisle).use { it.readBytes() }
        for (kind in Kind.entries) {
            shadowOf(app.contentResolver).registerInputStream(first, png.inputStream())
            Batch.receive(app, kind, listOf(first))
            val batch = requireNotNull(Batch.next())
            val url = HOME + ".android/" + batch.token + "/"
            assertEquals(kind, batch.kind)
            assertFalse(batch.capture)
            assertNull(batch.response(url + "1"))
            assertNull(batch.response(url + "../0"))
            assertNull(batch.response(url.replace("www.", "other.") + "0"))
            val response = requireNotNull(batch.response(url + "0"))
            assertEquals("image/png", response.mimeType)
            assertEquals("no-store", response.responseHeaders["Cache-Control"])
            assertArrayEquals(png, response.data.use { it.readBytes() })
            batch.discard()
            assertNull(batch.response(url + "0"))
        }
    }

    @Test fun onlyAnExplicitCaptureIsMarkedForRecognition() {
        val frame = Bitmap.createBitmap(48, 96, Bitmap.Config.ARGB_8888)
        Batch.screenshot(app, Kind.Inventory, frame)
        val batch = requireNotNull(Batch.next())
        assertTrue(batch.capture)
        assertEquals(1, batch.count)
        assertEquals(Kind.Inventory, batch.kind)
        val response = requireNotNull(batch.response(HOME + ".android/" + batch.token + "/0"))
        assertEquals("image/jpeg", response.mimeType)
        response.data.close()
        batch.discard()
        frame.recycle()
    }

    @Test fun capturesStayPrivateUntilSubmittedAsOneOrderedBatch() {
        val draft = Batch.startCapture(app, Kind.Pokemon)
        fun add(width: Int) {
            val image = Bitmap.createBitmap(width, 64, Bitmap.Config.ARGB_8888)
            try { draft.addFrame(image) } finally { image.recycle() }
        }
        add(11)
        add(12)
        draft.undoFrame()
        add(13)
        assertNull(Batch.next())
        draft.submit()
        val result = requireNotNull(Batch.next())
        assertEquals(Kind.Pokemon,result.kind)
        assertTrue(result.capture)
        assertEquals(2,result.count)
        assertNull(Batch.next())
        val url = HOME+".android/"+result.token+"/"
        assertTrue(result.response(url+"0")!!.data.use { it.readBytes().isNotEmpty() })
        assertTrue(result.response(url+"1")!!.data.use { it.readBytes().isNotEmpty() })
        assertNull(result.response(url+"2"))
        result.discard()
        assertNull(result.response(url+"0"))
    }

    @Test fun cancelledBatchCannotBeDelivered() {
        val draft = Batch.startCapture(app, Kind.Pokemon)
        val image = Bitmap.createBitmap(16, 16, Bitmap.Config.ARGB_8888)
        repeat(30) { draft.addFrame(image) }
        assertThrows(IllegalArgumentException::class.java) { draft.addFrame(image) }
        draft.discard()
        assertThrows(IllegalStateException::class.java) { draft.submit() }
        assertNull(Batch.next())
        image.recycle()
    }

    @Test fun opensTheCorrectPageWithoutRawFileAccess() {
        val controller = org.robolectric.Robolectric.buildActivity(MainActivity::class.java).setup()
        val decor = controller.get().findViewById<android.view.ViewGroup>(android.R.id.content)
        val root = decor.getChildAt(0) as android.widget.LinearLayout
        val web = root.getChildAt(root.childCount - 1) as android.webkit.WebView
        assertEquals(HOME, shadowOf(web).lastLoadedUrl)
        assertFalse(web.settings.allowFileAccess)
        assertFalse(web.settings.allowContentAccess)
        controller.pause().stop().destroy()
    }

    @Test fun ballHidesBeforeCaptureAndCanStop() {
        var chosen: Kind? = null
        var stopped = false
        val ball = FloatingBall(app, { chosen = it }, { stopped = true })
        ball.show()
        val manager = app.getSystemService(android.view.WindowManager::class.java)
        val windows = org.robolectric.shadow.api.Shadow.extract<org.robolectric.shadows.ShadowWindowManagerImpl>(manager)
        val root = windows.views.filterIsInstance<android.widget.LinearLayout>().single()
        val icon = root.getChildAt(0)
        val menu = root.getChildAt(1) as android.widget.LinearLayout
        assertEquals(android.view.View.GONE, menu.visibility)
        for ((i, kind) in Kind.entries.withIndex()) {
            icon.performClick()
            assertEquals(android.view.View.VISIBLE, menu.visibility)
            menu.getChildAt(i).performClick()
            assertEquals(kind, chosen)
            assertEquals(android.view.View.INVISIBLE, root.visibility)
            ball.show()
        }
        icon.performClick()
        menu.getChildAt(3).performClick()
        assertTrue(stopped)
        ball.remove()
    }

    @Test fun batchMenuKeepsThePlayerInGameUntilExplicitRecognition() {
        val actions = mutableListOf<String>()
        val ball = FloatingBall(app, { actions.add(it.code) }, { actions.add("stop") },
            { actions.add("recognize") }, { actions.add("undo") }, { actions.add("cancel") })
        ball.show()
        val manager = app.getSystemService(android.view.WindowManager::class.java)
        val windows = org.robolectric.shadow.api.Shadow.extract<org.robolectric.shadows.ShadowWindowManagerImpl>(manager)
        val root = windows.views.filterIsInstance<android.widget.LinearLayout>().single()
        val menu = root.getChildAt(1) as android.widget.LinearLayout
        root.getChildAt(0).performClick()
        menu.getChildAt(0).performClick()
        ball.show()
        ball.updateBatch(1)
        assertEquals(android.view.View.VISIBLE,menu.visibility)
        menu.getChildAt(0).performClick()
        assertEquals(listOf("pokemon-batch","pokemon-batch"),actions)
        ball.show()
        ball.updateBatch(2)
        assertEquals("识别 2 张",(menu.getChildAt(1) as android.widget.Button).text.toString())
        menu.getChildAt(2).performClick()
        ball.updateBatch(1)
        menu.getChildAt(1).performClick()
        ball.updateBatch(30)
        assertEquals("识别 30 张",(menu.getChildAt(0) as android.widget.Button).text.toString())
        menu.getChildAt(2).performClick()
        assertEquals(listOf("undo","recognize","cancel"),actions.takeLast(3))
        ball.remove()
    }
}
