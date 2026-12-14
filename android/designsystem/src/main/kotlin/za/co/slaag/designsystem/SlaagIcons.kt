package za.co.slaag.designsystem

import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import za.co.slaag.designsystem.brand.BrandTokens

/**
 * The product's stroke icons, from the same path data as the web (packages/ui/src/icons.tsx):
 * 24 grid, round caps. Tint them with the Icon's tint.
 */
object SlaagIcons {
    val Check = stroke("Check", 3f, "M5 12.5l4.5 4.5L19 7.5")
    val Close = stroke("Close", 2.5f, "M6 6l12 12M18 6L6 18")
    val ArrowRight = stroke("ArrowRight", 2.5f, "M5 12h14M13 6l6 6-6 6")
    val Plus = stroke("Plus", 2.5f, "M12 5v14M5 12h14")
    val Hint = stroke("Hint", 2.5f, "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z")
    val Almost = stroke("Almost", 2.5f, "M4 14c2-3 4-3 6 0s4 3 6 0 3-2 4-1")

    private fun stroke(name: String, width: Float, path: String): ImageVector =
        ImageVector.Builder(
            name = name,
            defaultWidth = BrandTokens.Space.S6,
            defaultHeight = BrandTokens.Space.S6,
            viewportWidth = 24f,
            viewportHeight = 24f,
        ).addPath(
            pathData = PathParser().parsePathString(path).toNodes(),
            fill = null,
            stroke = SolidColor(BrandTokens.Colors.Text.default),
            strokeLineWidth = width,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
        ).build()
}
