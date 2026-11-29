package ae.tapy.glasses

import android.content.Context
import android.content.Intent
import com.meta.wearable.dat.core.Wearables
import com.meta.wearable.dat.core.types.Permission
import com.meta.wearable.dat.core.types.PermissionStatus
import expo.modules.kotlin.activityresult.AppContextActivityResultContract

// The glasses CAMERA permission is granted in the Meta AI app ("Allow once" / "Allow always").
// Wraps DAT's RequestPermissionContract so an Expo module can launch it.
internal class GlassesCameraPermissionContract : AppContextActivityResultContract<Permission, String> {
  private val contract = Wearables.RequestPermissionContract()

  override fun createIntent(context: Context, input: Permission): Intent = contract.createIntent(context, input)

  override fun parseResult(input: Permission, resultCode: Int, intent: Intent?): String =
    statusName(contract.parseResult(resultCode, intent).getOrDefault(PermissionStatus.Denied))
}

internal fun statusName(status: PermissionStatus): String =
  if (status == PermissionStatus.Granted) "granted" else "denied"
