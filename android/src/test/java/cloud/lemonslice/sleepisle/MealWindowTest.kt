package cloud.lemonslice.sleepisle

import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.shadow.api.Shadow
import org.robolectric.shadows.ShadowWindowManagerImpl

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [33])
class MealWindowTest {
    private val json = """{"title":"苹果派","total":16,"rows":[
        {"icon":"apple.png","name":"苹果","count":12},{"icon":"milk.png","name":"牛奶","count":4}]}"""

    @Test fun validatesNamesAndTotals() {
        assertEquals(listOf(12,4), MealCard.parse(json).rows.map { it.count })
        for (bad in listOf(json.replace("16","15"),json.replace("apple.png","../apple.png"),
            json.replace("milk.png","apple.png"))) {
            assertThrows(IllegalArgumentException::class.java) { MealCard.parse(bad) }
        }
    }

    @Test fun showCollapseHideForScreenshotAndClose() {
        val app = RuntimeEnvironment.getApplication()
        val windows = Shadow.extract<ShadowWindowManagerImpl>(app.getSystemService(WindowManager::class.java))
        val window = MealWindow(app)
        window.show(MealCard.parse(json))
        val root = windows.views.filterIsInstance<LinearLayout>().single()
        val header = root.getChildAt(0) as LinearLayout
        header.getChildAt(0).performClick()
        assertEquals(View.GONE, root.getChildAt(1).visibility)
        header.getChildAt(0).performClick()
        assertEquals(View.VISIBLE,root.getChildAt(1).visibility)
        MealWindow.hideForCapture(true)
        assertEquals(View.INVISIBLE,root.visibility)
        MealWindow.hideForCapture(false)
        assertEquals(View.VISIBLE,root.visibility)
        header.getChildAt(1).performClick()
        assertFalse(windows.views.contains(root))
    }
}
