package za.co.slaag.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import za.co.slaag.designsystem.brand.BrandTokens
import za.co.slaag.designsystem.brand.BrandTokens.Components.AnswerChoice as Choice

/** idle: can be picked. correct: the right answer. notYet: the child's wrong pick (never red). dimmed: the others. */
enum class AnswerChoiceState { Idle, Correct, NotYet, Dimmed }

/** One multiple-choice answer on a child screen. Only [AnswerChoiceState.Idle] answers take taps. */
@Composable
fun AnswerChoice(
    letter: String,
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    state: AnswerChoiceState = AnswerChoiceState.Idle,
    stateLabel: String? = null,
) {
    val s = when (state) {
        AnswerChoiceState.Idle -> Choice.State.Idle.run { listOf(fill, on, border, badgeFill, badgeOn) }
        AnswerChoiceState.Correct -> Choice.State.Correct.run { listOf(fill, on, border, badgeFill, badgeOn) }
        AnswerChoiceState.NotYet -> Choice.State.NotYet.run { listOf(fill, on, border, badgeFill, badgeOn) }
        AnswerChoiceState.Dimmed -> Choice.State.Dimmed.run { listOf(fill, on, border, badgeFill, badgeOn) }
    }
    val (fill, on, border, badgeFill, badgeOn) = s
    val shape = RoundedCornerShape(Choice.radius)
    Box(
        modifier
            .fillMaxWidth()
            .alpha(if (state == AnswerChoiceState.Dimmed) Choice.dimmedOpacity else 1f)
            .clickable(enabled = state == AnswerChoiceState.Idle, role = Role.Button, onClick = onClick)
            .semantics { if (stateLabel != null && state != AnswerChoiceState.Idle) stateDescription = stateLabel },
    ) {
        Box(Modifier.matchParentSize().padding(top = Choice.edge).background(border, shape))
        Row(
            Modifier
                .padding(bottom = Choice.edge)
                .fillMaxWidth()
                .heightIn(min = Choice.minHeight)
                .background(fill, shape)
                .border(Choice.borderWidth, border, shape)
                .padding(start = Choice.paddingLeft, end = Choice.paddingRight),
            horizontalArrangement = Arrangement.spacedBy(Choice.gap),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Box(Modifier.size(Choice.badgeSize).background(badgeFill, CircleShape), contentAlignment = Alignment.Center) {
                if (state == AnswerChoiceState.Correct) Icon(SlaagIcons.Check, null, tint = badgeOn)
                else Text(letter, style = brandText(Choice.badgeFontSize, Choice.badgeFontWeight), color = badgeOn)
            }
            Text(text, style = brandText(Choice.fontSize, Choice.fontWeight), color = on)
        }
    }
}
