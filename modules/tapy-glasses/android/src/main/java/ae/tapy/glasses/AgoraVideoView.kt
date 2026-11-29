package ae.tapy.glasses

import android.content.Context
import android.view.SurfaceView
import android.view.ViewGroup
import android.widget.FrameLayout
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.views.ExpoView
import io.agora.rtc2.RtcEngine
import io.agora.rtc2.video.VideoCanvas

// Shows the remote glasses video of the current call (family side). Empty until the first frame.
class AgoraVideoView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  private var surface: SurfaceView? = null
  private var attachedUid: Int? = null

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    AgoraCall.register(this)
  }

  override fun onDetachedFromWindow() {
    AgoraCall.unregister(this)
    clear()
    super.onDetachedFromWindow()
  }

  internal fun attach(engine: RtcEngine?, uid: Int?) {
    if (engine == null || uid == null) {
      clear()
      return
    }
    if (uid == attachedUid && surface != null) return
    clear()
    val view = SurfaceView(context)
    addView(view, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
    surface = view
    attachedUid = uid
    AgoraCall.setupRemote(VideoCanvas(view, VideoCanvas.RENDER_MODE_FIT, uid))
    requestLayout()
  }

  private fun clear() {
    surface?.let { removeView(it) }
    surface = null
    attachedUid = null
  }

  // React Native does not lay out native children added later; do it ourselves.
  override fun requestLayout() {
    super.requestLayout()
    post {
      measure(MeasureSpec.makeMeasureSpec(width, MeasureSpec.EXACTLY), MeasureSpec.makeMeasureSpec(height, MeasureSpec.EXACTLY))
      layout(left, top, right, bottom)
    }
  }
}
