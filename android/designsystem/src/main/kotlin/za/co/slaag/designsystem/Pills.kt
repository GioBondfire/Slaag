package za.co.slaag.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import za.co.slaag.designsystem.brand.BrandTokens
import za.co.slaag.designsystem.brand.BrandTokens.Components.ProgressBar as ProgressBarTokens
import za.co.slaag.designsystem.brand.BrandTokens.Components.ReadinessPill as Pill

enum class ReadinessStatus { OnTrack, NeedsAttention, NotStarted }

internal data class ReadinessColours(val surface: Color, val text: Color, val dot: Color, val border: Color?)

internal fun readinessColours(status: ReadinessStatus) = when (status) {
    ReadinessStatus.OnTrack -> Pill.State.OnTrack.run { ReadinessColours(surface, text, dot, null) }
    ReadinessStatus.NeedsAttention -> Pill.State.NeedsAttention.run { ReadinessColours(surface, text, dot, null) }
    ReadinessStatus.NotStarted -> Pill.State.NotStarted.run { ReadinessColours(surface, text, dot, border) }
}

/** A child's readiness for a test, on parent screens. The label always says it in words; the colour only backs it up. */
@Composable
fun ReadinessPill(status: ReadinessStatus, label: String, modifier: Modifier = Modifier, compact: Boolean = false) {
    val c = readinessColours(status)
    val shape = RoundedCornerShape(Pill.radius)
    Row(
        modifier
            .background(c.surface, shape)
            .then(if (c.border != null) Modifier.border(BrandTokens.Registers.Parent.Border.width, c.border, shape) else Modifier)
            .padding(
                horizontal = if (compact) Pill.Compact.paddingX else Pill.paddingX,
                vertical = if (compact) Pill.Compact.paddingY else Pill.paddingY,
            ),
        horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(if (compact) Pill.Compact.dotSize else Pill.dotSize).background(c.dot, CircleShape))
        Text(label, style = brandText(if (compact) Pill.Compact.fontSize else Pill.fontSize, Pill.fontWeight), color = c.text)
    }
}

/** The child's vonkies (credits). */
@Composable
fun CreditsCounter(count: Int, modifier: Modifier = Modifier, compact: Boolean = false) {
    val t = BrandTokens.Components.CreditsCounter
    Row(
        modifier
            .then(if (compact) Modifier else Modifier.height(t.height))
            .background(t.fill, RoundedCornerShape(t.radius))
            .padding(horizontal = if (compact) BrandTokens.Space.S2 else t.paddingX, vertical = if (compact) BrandTokens.Space.S1 else BrandTokens.Space.S0),
        horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S2),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(BrandTokens.Space.S5).background(t.iconFill, CircleShape).border(BrandTokens.Space.S1 / 2, t.iconEdge, CircleShape))
        Text(if (compact) "+$count" else "$count", style = brandText(t.fontSize, t.fontWeight), color = BrandTokens.Colors.Reward.Credits.on)
    }
}

/** Progress towards a test or through a session. Child bars are thick, parent bars thin. */
@Composable
fun SlaagProgressBar(
    value: Float,
    register: Register,
    modifier: Modifier = Modifier,
    status: ReadinessStatus? = null,
) {
    val t = BrandTokens.Components.ProgressBar
    val shape = RoundedCornerShape(t.radius)
    val fill = status?.let { readinessColours(it).dot } ?: t.fill
    Box(
        modifier
            .height(if (register == Register.Child) ProgressBarTokens.Height.child else ProgressBarTokens.Height.parent)
            .background(t.track, shape),
    ) {
        androidx.compose.material3.LinearProgressIndicator(
            progress = { value.coerceIn(0f, 1f) },
            modifier = Modifier.matchParentSize(),
            color = fill,
            trackColor = t.track,
            gapSize = BrandTokens.Space.S0,
            drawStopIndicator = {},
        )
    }
}
