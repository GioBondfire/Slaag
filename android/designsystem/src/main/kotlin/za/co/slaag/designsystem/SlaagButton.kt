package za.co.slaag.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import za.co.slaag.designsystem.brand.BrandTokens
import za.co.slaag.designsystem.brand.BrandTokens.Components.Button.Parent as ParentTokens
import za.co.slaag.designsystem.brand.BrandTokens.Components.Button.Child as ChildTokens

/**
 * A button's look. The register comes with the variant: child buttons are pills with a solid bottom edge
 * that presses down; parent buttons are flat with a 10 radius. Same names as @slaag/ui's Button.
 */
sealed interface ButtonVariant {
    enum class Child : ButtonVariant { Primary, Signature, Secondary, Spark, Ghost }
    enum class Parent : ButtonVariant { Primary, Secondary, Tonal, Tertiary, Danger, Signature }
}

enum class ButtonSize { Lg, Md }

private data class ButtonColours(val fill: Color, val fillPressed: Color, val on: Color, val edge: Color?, val border: Color?)

private fun colours(variant: ButtonVariant): ButtonColours = when (variant) {
    ButtonVariant.Child.Primary -> ChildTokens.Variant.Primary.run { ButtonColours(fill, fillPressed, on, edge, null) }
    ButtonVariant.Child.Signature -> ChildTokens.Variant.Signature.run { ButtonColours(fill, fillPressed, on, edge, null) }
    ButtonVariant.Child.Secondary -> ChildTokens.Variant.Secondary.run { ButtonColours(fill, fillPressed, on, edge, border) }
    ButtonVariant.Child.Spark -> ChildTokens.Variant.Spark.run { ButtonColours(fill, fillPressed, on, edge, null) }
    ButtonVariant.Child.Ghost -> ChildTokens.Variant.Ghost.run { ButtonColours(fill, fillPressed, on, null, null) }
    ButtonVariant.Parent.Primary -> ParentTokens.Variant.Primary.run { ButtonColours(fill, fillHover, on, null, null) }
    ButtonVariant.Parent.Secondary -> ParentTokens.Variant.Secondary.run { ButtonColours(fill, fillHover, on, null, border) }
    ButtonVariant.Parent.Tonal -> ParentTokens.Variant.Tonal.run { ButtonColours(fill, fillHover, on, null, null) }
    ButtonVariant.Parent.Tertiary -> ParentTokens.Variant.Tertiary.run { ButtonColours(fill, fillHover, on, null, null) }
    ButtonVariant.Parent.Danger -> ParentTokens.Variant.Danger.run { ButtonColours(fill, fillHover, on, null, null) }
    ButtonVariant.Parent.Signature -> ParentTokens.Variant.Signature.run { ButtonColours(fill, fillHover, on, null, null) }
}

/**
 * The one button for both apps. Give [text], or only [icon] with [contentDescription] for an icon button.
 * While [loading] it shows a spinner and ignores taps.
 */
@Composable
fun SlaagButton(
    onClick: () -> Unit,
    variant: ButtonVariant,
    modifier: Modifier = Modifier,
    text: String? = null,
    size: ButtonSize = ButtonSize.Lg,
    leadingIcon: ImageVector? = null,
    trailingIcon: ImageVector? = null,
    icon: ImageVector? = null,
    contentDescription: String? = null,
    enabled: Boolean = true,
    loading: Boolean = false,
) {
    require(text != null || (icon != null && contentDescription != null)) {
        "A button needs text, or an icon with a contentDescription."
    }
    val child = variant is ButtonVariant.Child
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val focused by interaction.collectIsFocusedAsState()
    val c = colours(variant)
    val active = enabled && !loading

    val height: Dp
    val paddingX: Dp
    val shape: RoundedCornerShape
    val textStyle = if (child) {
        height = if (icon != null) ChildTokens.iconSize else if (size == ButtonSize.Lg) ChildTokens.Height.lg else ChildTokens.Height.md
        paddingX = if (size == ButtonSize.Lg) ChildTokens.PaddingX.lg else ChildTokens.PaddingX.md
        shape = RoundedCornerShape(ChildTokens.radius)
        brandText(ChildTokens.fontSize, ChildTokens.fontWeight)
    } else {
        height = if (icon != null) ParentTokens.iconSize else if (size == ButtonSize.Lg) ParentTokens.Height.lg else ParentTokens.Height.md
        paddingX = if (size == ButtonSize.Lg) ParentTokens.PaddingX.lg else ParentTokens.PaddingX.md
        shape = RoundedCornerShape(ParentTokens.radius)
        if (size == ButtonSize.Lg) brandText(ParentTokens.FontSize.lg, ParentTokens.FontWeight.lg)
        else brandText(ParentTokens.FontSize.md, ParentTokens.FontWeight.md)
    }

    val fill = when {
        !enabled -> if (child) ChildTokens.Disabled.fill else ParentTokens.Disabled.fill
        pressed -> c.fillPressed
        else -> c.fill
    }
    val on = if (!enabled) (if (child) ChildTokens.Disabled.on else ParentTokens.Disabled.on) else c.on
    // Child buttons sit on their edge; pressing moves the face down until only edgePressed shows.
    val edge = if (child && enabled && c.edge != null) ChildTokens.edge else BrandTokens.Space.S0
    val sink = if (pressed && edge > BrandTokens.Space.S0) ChildTokens.edge - ChildTokens.edgePressed else BrandTokens.Space.S0
    val ringWidth = if (child) BrandTokens.Registers.Child.Focus.ringWidth else BrandTokens.Registers.Parent.Focus.ringWidth
    val ringOffset = if (child) BrandTokens.Registers.Child.Focus.ringOffset else BrandTokens.Registers.Parent.Focus.ringOffset
    val ringColour = if (child) BrandTokens.Registers.Child.Focus.color else BrandTokens.Registers.Parent.Focus.color

    Box(
        modifier
            .then(if (focused) Modifier.border(ringWidth, ringColour, shape).padding(ringWidth + ringOffset) else Modifier)
            .height(height + edge)
            .clickable(interaction, indication = null, enabled = active, role = Role.Button, onClick = onClick)
            .semantics { if (contentDescription != null) this.contentDescription = contentDescription },
    ) {
        if (edge > BrandTokens.Space.S0) Box(Modifier.matchParentSize().padding(top = edge).background(c.edge ?: fill, shape))
        Row(
            Modifier
                .padding(top = sink, bottom = edge - sink)
                .height(height)
                .background(fill, shape)
                .then(if (c.border != null) Modifier.border(if (child) ChildTokens.borderWidth else ParentTokens.borderWidth, c.border, shape) else Modifier)
                .padding(horizontal = if (icon != null) BrandTokens.Space.S0 else paddingX),
            horizontalArrangement = Arrangement.spacedBy(if (child) ChildTokens.gap else ParentTokens.gap, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            when {
                loading -> CircularProgressIndicator(Modifier.size(BrandTokens.Space.S5), color = on, strokeWidth = BrandTokens.Space.S1 / 2)
                icon != null -> Box(Modifier.size(height), contentAlignment = Alignment.Center) { Icon(icon, null, tint = on) }
                else -> {
                    leadingIcon?.let { Icon(it, null, tint = on) }
                    Text(text!!, style = textStyle, color = on)
                    trailingIcon?.let { Icon(it, null, tint = on) }
                }
            }
        }
    }
}

