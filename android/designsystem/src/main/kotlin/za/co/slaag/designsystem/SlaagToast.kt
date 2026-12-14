package za.co.slaag.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import za.co.slaag.designsystem.brand.BrandTokens
import za.co.slaag.designsystem.brand.BrandTokens.Components.Toast as T

/** How long a toast stays, from the brand file. Show it bottom-centre. */
val TOAST_DURATION_MS: Long = T.durationMs.toLong()

/** A short confirmation on navy ("Gestoor"). Optional [actionLabel] such as "Ontdoen". */
@Composable
fun SlaagToast(
    message: String,
    modifier: Modifier = Modifier,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null,
    showIcon: Boolean = true,
) {
    val shape = RoundedCornerShape(T.radius)
    val type = BrandTokens.Registers.Parent.Type.Body
    Row(
        modifier
            .shadow(BrandTokens.Space.S2, shape)
            .background(T.surface, shape)
            .padding(horizontal = T.paddingX, vertical = T.paddingY)
            .semantics { liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(T.gap),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (showIcon) Icon(SlaagIcons.Check, null, tint = T.icon)
        Text(message, style = brandText(type.family, type.size, type.lineHeight, type.weight), color = T.text)
        if (actionLabel != null && onAction != null) {
            Text(
                actionLabel,
                Modifier.clickable(role = Role.Button, onClick = onAction),
                style = brandText(type.family, type.size, type.lineHeight, BrandTokens.Registers.Parent.Type.H3.weight),
                color = T.action,
            )
        }
    }
}
