package za.co.slaag.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import za.co.slaag.designsystem.brand.BrandTokens
import za.co.slaag.designsystem.brand.BrandTokens.Components.FeedbackPanel as Panel

/** correct: lime. partial ("almost"): orange. notYet: neutral grey, never red. */
enum class FeedbackKind { Correct, Partial, NotYet }

/** What the child sees after answering. [reward] shows "+n" vonkies; [action] is usually a "Volgende" button. */
@Composable
fun FeedbackPanel(
    kind: FeedbackKind,
    title: String,
    body: String,
    modifier: Modifier = Modifier,
    reward: Int? = null,
    action: (@Composable () -> Unit)? = null,
) {
    data class K(val surface: Color, val badgeFill: Color, val badgeBorder: Color?, val badgeIcon: Color, val title: Color, val body: Color)
    val k = when (kind) {
        FeedbackKind.Correct -> Panel.Kind.Correct.run { K(surface, badgeFill, null, badgeIcon, this.title, this.body) }
        FeedbackKind.Partial -> Panel.Kind.Partial.run { K(surface, badgeFill, null, badgeIcon, this.title, this.body) }
        FeedbackKind.NotYet -> Panel.Kind.NotYet.run { K(surface, badgeFill, badgeBorder, badgeIcon, this.title, this.body) }
    }
    val icon = when (kind) {
        FeedbackKind.Correct -> SlaagIcons.Check
        FeedbackKind.Partial -> SlaagIcons.Almost
        FeedbackKind.NotYet -> SlaagIcons.Hint
    }
    Row(
        modifier
            .fillMaxWidth()
            .background(k.surface, RoundedCornerShape(Panel.radius))
            .padding(horizontal = Panel.paddingX, vertical = Panel.paddingY)
            .semantics { liveRegion = LiveRegionMode.Polite },
        horizontalArrangement = Arrangement.spacedBy(Panel.gap),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            Modifier
                .size(Panel.badgeSize)
                .background(k.badgeFill, CircleShape)
                .then(if (k.badgeBorder != null) Modifier.border(BrandTokens.Registers.Parent.Border.width * 2, k.badgeBorder, CircleShape) else Modifier),
            contentAlignment = Alignment.Center,
        ) { Icon(icon, null, tint = k.badgeIcon) }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(BrandTokens.Space.S1)) {
            Row(horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S2), verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = brandText(Panel.titleSize, Panel.titleWeight), color = k.title)
                if (reward != null && reward > 0) CreditsCounter(reward, compact = true)
            }
            Text(body, style = brandText(Panel.bodySize, BrandTokens.Registers.Child.Type.Body.weight), color = k.body)
        }
        action?.invoke()
    }
}
