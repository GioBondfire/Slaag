package za.co.slaag.designsystem

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.TextUnit
import za.co.slaag.designsystem.brand.BrandTokens.Colors as C
import za.co.slaag.designsystem.brand.FontRole

/** Child screens are big, round and tactile; parent screens calm and flat. Every component takes one. */
enum class Register { Child, Parent }

/** The brand's two typefaces, bundled by the app (res/font) and passed to [SlaagTheme]. */
@Immutable
data class SlaagFonts(val display: FontFamily, val text: FontFamily)

private val LocalSlaagFonts = staticCompositionLocalOf { SlaagFonts(FontFamily.Default, FontFamily.Default) }

/**
 * Wraps every screen. Colours, sizes and type come from the generated [BrandTokens] of the flavor being
 * built (packages/brands/<brand>.json → build-compose.mjs); Material 3 gets the brand colours so stray
 * Material components still look on-brand, but screens use the :designsystem components.
 */
@Composable
fun SlaagTheme(
    displayFont: FontFamily = FontFamily.Default,
    textFont: FontFamily = FontFamily.Default,
    content: @Composable () -> Unit,
) {
    val scheme = lightColorScheme(
        primary = C.Primary.fill,
        onPrimary = C.Primary.on,
        primaryContainer = C.Primary.soft,
        onPrimaryContainer = C.Primary.onSoft,
        secondary = C.Signature.fill,
        onSecondary = C.Signature.on,
        tertiary = C.Spark.fill,
        onTertiary = C.Spark.on,
        background = C.Background.page,
        onBackground = C.Text.default,
        surface = C.Surface.default,
        onSurface = C.Text.default,
        surfaceVariant = C.Surface.sunken,
        onSurfaceVariant = C.Text.muted,
        outline = C.Border.strong,
        outlineVariant = C.Border.default,
        error = C.Danger.fill,
        onError = C.Danger.on,
        errorContainer = C.Danger.soft,
        onErrorContainer = C.Danger.onSoft,
        scrim = C.Overlay.scrim,
        inverseSurface = C.Inverse.surface,
        inverseOnSurface = C.Inverse.text,
        inversePrimary = C.Inverse.action,
    )
    CompositionLocalProvider(LocalSlaagFonts provides SlaagFonts(displayFont, textFont)) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}

object SlaagTheme {
    val fonts: SlaagFonts
        @Composable @ReadOnlyComposable get() = LocalSlaagFonts.current
}

/** A text style from a brand type spec (family role, size, line height, weight). */
@Composable
@ReadOnlyComposable
internal fun brandText(family: FontRole, size: TextUnit, lineHeight: TextUnit, weight: FontWeight): TextStyle =
    TextStyle(
        fontFamily = if (family == FontRole.Display) SlaagTheme.fonts.display else SlaagTheme.fonts.text,
        fontSize = size,
        lineHeight = lineHeight,
        fontWeight = weight,
    )

/** A text style at a component's own size, in the text typeface. */
@Composable
@ReadOnlyComposable
internal fun brandText(size: TextUnit, weight: FontWeight): TextStyle =
    TextStyle(fontFamily = SlaagTheme.fonts.text, fontSize = size, fontWeight = weight)
