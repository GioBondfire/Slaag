package za.co.slaag.designsystem.gallery

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import za.co.slaag.designsystem.AnswerChoice
import za.co.slaag.designsystem.AnswerChoiceState
import za.co.slaag.designsystem.ButtonSize
import za.co.slaag.designsystem.ButtonVariant
import za.co.slaag.designsystem.ChildSummaryCard
import za.co.slaag.designsystem.CreditsCounter
import za.co.slaag.designsystem.FeedbackKind
import za.co.slaag.designsystem.FeedbackPanel
import za.co.slaag.designsystem.ReadinessPill
import za.co.slaag.designsystem.ReadinessStatus
import za.co.slaag.designsystem.Register
import za.co.slaag.designsystem.SlaagButton
import za.co.slaag.designsystem.SlaagIcons
import za.co.slaag.designsystem.SlaagProgressBar
import za.co.slaag.designsystem.SlaagTheme
import za.co.slaag.designsystem.SlaagToast
import za.co.slaag.designsystem.brand.BrandTokens

/*
 * The Android kitchen sink: the same sections and sample copy as the canvas page "Kitchen sink UI"
 * (https://claude.ai/artifact/WaWrEGrcdCzBe9NqiDhK9G#page-ce0872714a29) and the web page
 * (pnpm --filter @slaag/ui kitchen-sink). Open this file in Android Studio's preview pane and compare
 * side by side whenever the canvas or a component changes.
 */

private const val GALLERY_WIDTH = 420

@Composable
private fun Section(number: String, title: String, content: @Composable () -> Unit) {
    Column(
        Modifier.background(BrandTokens.Colors.Background.page).padding(BrandTokens.Space.S6),
        verticalArrangement = Arrangement.spacedBy(BrandTokens.Space.S4),
    ) {
        Text("$number · $title", color = BrandTokens.Colors.Text.default, fontSize = BrandTokens.Registers.Parent.Type.H2.size)
        content()
    }
}

@Preview(name = "02 Buttons · child", widthDp = GALLERY_WIDTH)
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ButtonsChildPreview() = SlaagTheme {
    Section("02", "Buttons · child") {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S3), verticalArrangement = Arrangement.spacedBy(BrandTokens.Space.S3)) {
            SlaagButton({}, ButtonVariant.Child.Primary, text = "Begin", trailingIcon = SlaagIcons.ArrowRight)
            SlaagButton({}, ButtonVariant.Child.Signature, text = "Kontroleer")
            SlaagButton({}, ButtonVariant.Child.Secondary, text = "Wenk", leadingIcon = SlaagIcons.Hint)
            SlaagButton({}, ButtonVariant.Child.Spark, text = "Eis beloning")
            SlaagButton({}, ButtonVariant.Child.Ghost, text = "Slaan oor")
            SlaagButton({}, ButtonVariant.Child.Primary, text = "Begin", size = ButtonSize.Md)
            SlaagButton({}, ButtonVariant.Child.Primary, text = "Laai", loading = true)
            SlaagButton({}, ButtonVariant.Child.Primary, text = "Begin", enabled = false)
            SlaagButton({}, ButtonVariant.Child.Secondary, icon = SlaagIcons.Close, contentDescription = "Maak toe")
        }
    }
}

@Preview(name = "02 Buttons · parent", widthDp = GALLERY_WIDTH)
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ButtonsParentPreview() = SlaagTheme {
    Section("02", "Buttons · parent") {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S3), verticalArrangement = Arrangement.spacedBy(BrandTokens.Space.S3)) {
            SlaagButton({}, ButtonVariant.Parent.Primary, text = "Voeg kind by", leadingIcon = SlaagIcons.Plus)
            SlaagButton({}, ButtonVariant.Parent.Secondary, text = "Kanselleer")
            SlaagButton({}, ButtonVariant.Parent.Tonal, text = "Bekyk toetse")
            SlaagButton({}, ButtonVariant.Parent.Tertiary, text = "Meer")
            SlaagButton({}, ButtonVariant.Parent.Danger, text = "Verwyder")
            SlaagButton({}, ButtonVariant.Parent.Signature, text = "Teken in")
            SlaagButton({}, ButtonVariant.Parent.Primary, text = "Stoor", size = ButtonSize.Md)
            SlaagButton({}, ButtonVariant.Parent.Primary, text = "Stoor", enabled = false)
        }
    }
}

@Preview(name = "04 Answer choices and feedback", widthDp = GALLERY_WIDTH)
@Composable
fun AnswersPreview() = SlaagTheme {
    var picked by remember { mutableStateOf<String?>(null) }
    fun state(letter: String) = when {
        picked == null -> AnswerChoiceState.Idle
        letter == "B" -> AnswerChoiceState.Correct
        letter == picked -> AnswerChoiceState.NotYet
        else -> AnswerChoiceState.Dimmed
    }
    Section("04", "Answer choices and feedback") {
        listOf("A" to "3/4", "B" to "5/8", "C" to "7/12").forEach { (l, t) ->
            AnswerChoice(l, t, onClick = { picked = l }, state = state(l), stateLabel = if (l == "B") "Korrek" else "Nog nie")
        }
        FeedbackPanel(FeedbackKind.Correct, "Mooi so!", "5/8 is reg. Jy het die noemers gelyk gemaak.", reward = 5)
        FeedbackPanel(FeedbackKind.Partial, "Amper!", "Jy is op die regte pad. Kyk weer na die noemer.")
        FeedbackPanel(FeedbackKind.NotYet, "Nog nie", "Kom ons kyk saam hoe dit werk.")
    }
}

@Preview(name = "05–06 Badges and progress", widthDp = GALLERY_WIDTH)
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun BadgesPreview() = SlaagTheme {
    Section("05", "Badges, rewards and progress") {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(BrandTokens.Space.S2), verticalArrangement = Arrangement.spacedBy(BrandTokens.Space.S2)) {
            ReadinessPill(ReadinessStatus.OnTrack, "Op koers")
            ReadinessPill(ReadinessStatus.NeedsAttention, "Aandag nodig")
            ReadinessPill(ReadinessStatus.NotStarted, "Nog nie begin")
            ReadinessPill(ReadinessStatus.OnTrack, "Op koers", compact = true)
            CreditsCounter(120)
        }
        SlaagProgressBar(0.6f, Register.Child, Modifier.width(BrandTokens.Components.Dialog.maxWidth))
        SlaagProgressBar(0.35f, Register.Parent, Modifier.width(BrandTokens.Components.Dialog.maxWidth), ReadinessStatus.NeedsAttention)
    }
}

@Preview(name = "07 Cards", widthDp = GALLERY_WIDTH)
@Composable
fun CardsPreview() = SlaagTheme {
    Section("07", "Cards") {
        ChildSummaryCard(
            name = "Mia", detail = "Graad 5 · Wiskunde-toets oor 4 dae",
            status = ReadinessStatus.OnTrack, statusLabel = "Op koers",
            percent = 78, percentCaption = "gereed",
            linkLabel = "Bekyk Mia se vordering", onOpen = {},
        )
        ChildSummaryCard(
            name = "Ruan", detail = "Graad 3 · Geen toets geskeduleer nie",
            status = ReadinessStatus.NotStarted, statusLabel = "Nog nie begin",
            linkLabel = "Skeduleer 'n toets", onOpen = {},
        )
    }
}

@Preview(name = "08 Alerts · toast", widthDp = GALLERY_WIDTH)
@Composable
fun ToastPreview() = SlaagTheme {
    Section("08", "Toast") {
        SlaagToast("Gestoor", actionLabel = "Ontdoen", onAction = {})
        SlaagToast("Toets bygevoeg vir Mia")
    }
}
