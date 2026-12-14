package za.co.slaag.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import za.co.slaag.designsystem.brand.BrandTokens
import za.co.slaag.designsystem.brand.BrandTokens.Registers.Parent.Type as ParentType

/** One child on the parent dashboard: who, how ready, and a link to their detail. */
@Composable
fun ChildSummaryCard(
    name: String,
    detail: String,
    status: ReadinessStatus,
    statusLabel: String,
    linkLabel: String,
    onOpen: () -> Unit,
    modifier: Modifier = Modifier,
    percent: Int? = null,
    percentCaption: String? = null,
) {
    val card = BrandTokens.Components.Card.Parent
    val shape = RoundedCornerShape(card.radius)
    Column(
        modifier
            .fillMaxWidth()
            .background(card.fill, shape)
            .border(card.borderWidth, card.border, shape)
            .padding(card.padding),
        verticalArrangement = Arrangement.spacedBy(BrandTokens.Space.S4),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S3), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(BrandTokens.Space.S12).background(BrandTokens.Colors.Primary.soft, CircleShape), contentAlignment = Alignment.Center) {
                Text(name.take(1).uppercase(), style = brandText(ParentType.H2.family, ParentType.H2.size, ParentType.H2.lineHeight, ParentType.H3.weight), color = BrandTokens.Colors.Primary.onSoft)
            }
            Column(Modifier.weight(1f)) {
                Text(name, Modifier.semantics { heading() }, style = brandText(ParentType.H3.family, ParentType.H3.size, ParentType.H3.lineHeight, ParentType.H3.weight), color = BrandTokens.Colors.Text.default)
                Text(detail, style = brandText(ParentType.Caption.family, ParentType.Caption.size, ParentType.Caption.lineHeight, ParentType.Caption.weight), color = BrandTokens.Colors.Text.subtle)
            }
            ReadinessPill(status, statusLabel, compact = true)
        }
        if (percent != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S2), verticalAlignment = Alignment.Bottom) {
                Text("$percent%", style = brandText(ParentType.H1.family, ParentType.H1.size, ParentType.H1.lineHeight, ParentType.H1.weight), color = BrandTokens.Colors.Text.default)
                percentCaption?.let { Text(it, style = brandText(ParentType.Caption.family, ParentType.Caption.size, ParentType.Caption.lineHeight, ParentType.Caption.weight), color = BrandTokens.Colors.Text.subtle) }
            }
            SlaagProgressBar(percent / 100f, Register.Parent, Modifier.fillMaxWidth(), status)
        }
        Row(
            Modifier.clickable(role = Role.Button, onClick = onOpen),
            horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S1),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(linkLabel, style = brandText(ParentType.Body.family, ParentType.Body.size, ParentType.Body.lineHeight, ParentType.H3.weight), color = BrandTokens.Colors.Text.link)
            Icon(SlaagIcons.ArrowRight, null, tint = BrandTokens.Colors.Text.link)
        }
    }
}
