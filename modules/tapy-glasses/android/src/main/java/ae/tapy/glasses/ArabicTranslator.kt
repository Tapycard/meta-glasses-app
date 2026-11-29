package ae.tapy.glasses

import com.google.android.gms.tasks.Tasks
import com.google.mlkit.common.model.DownloadConditions
import com.google.mlkit.nl.translate.TranslateLanguage
import com.google.mlkit.nl.translate.Translation
import com.google.mlkit.nl.translate.TranslatorOptions
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

// English -> Arabic for the short scene descriptions (Azure only writes English captions).
// On-device ML Kit: the ~30 MB language model downloads once, then works offline. Only the
// caption text is translated; no image is involved. Safety warnings never come from here
// (they are fixed Arabic templates in phrases.ar.ts).
internal object ArabicTranslator {
  private val translator by lazy {
    Translation.getClient(
      TranslatorOptions.Builder()
        .setSourceLanguage(TranslateLanguage.ENGLISH)
        .setTargetLanguage(TranslateLanguage.ARABIC)
        .build(),
    )
  }

  @Volatile var ready = false
    private set
  private val downloading = AtomicBoolean(false)

  // Blocking; call from a background thread. Returns true when the model is on the phone.
  fun prepare(): Boolean {
    if (ready) return true
    Tasks.await(translator.downloadModelIfNeeded(DownloadConditions.Builder().build()), 120, TimeUnit.SECONDS)
    ready = true
    return true
  }

  // Starts the download without waiting for it.
  private fun prepareInBackground() {
    if (ready || !downloading.compareAndSet(false, true)) return
    translator.downloadModelIfNeeded(DownloadConditions.Builder().build())
      .addOnSuccessListener { ready = true }
      .addOnCompleteListener { downloading.set(false) }
  }

  // Blocking but short; call from a background thread. Never waits for the model download:
  // until the model is on the phone it fails at once, and the caller speaks English alone.
  fun translate(text: String): String {
    if (!ready) {
      prepareInBackground()
      throw IllegalStateException("Arabic model not downloaded yet")
    }
    return Tasks.await(translator.translate(text), 2, TimeUnit.SECONDS)
  }
}
