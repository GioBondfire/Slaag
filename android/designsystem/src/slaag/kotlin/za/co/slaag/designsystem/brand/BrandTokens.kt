// Generated from packages/brands/slaag.json by packages/brands/build-compose.mjs — do not edit by hand.
package za.co.slaag.designsystem.brand

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** Which of the brand's two typefaces a text style uses; SlaagTheme maps each to a FontFamily. */
enum class FontRole { Display, Text }

/** Tokens of the "Slaag" brand (flavor `slaag`). Read these through SlaagTheme; never copy the values. */
object BrandTokens {
    const val BRAND_ID = "slaag"
    const val DISPLAY_FONT = "Lexend"
    const val TEXT_FONT = "Nunito"

    object Palette {
        val lime50 = Color(0xFFF9F9DE)
        val lime100 = Color(0xFFF2F3BD)
        val lime200 = Color(0xFFE4E786)
        val lime300 = Color(0xFFCED534)
        val lime400 = Color(0xFFB9C216)
        val lime500 = Color(0xFF9AA916)
        val lime600 = Color(0xFF788A1D)
        val lime700 = Color(0xFF596C1E)
        val lime800 = Color(0xFF415217)
        val lime900 = Color(0xFF2E3B12)
        val teal50 = Color(0xFFECFAFA)
        val teal100 = Color(0xFFD7F4F4)
        val teal200 = Color(0xFFB5E6E6)
        val teal300 = Color(0xFF82CDCE)
        val teal400 = Color(0xFF52A7A9)
        val teal500 = Color(0xFF349092)
        val teal600 = Color(0xFF1E7779)
        val teal700 = Color(0xFF105E60)
        val teal800 = Color(0xFF034748)
        val teal900 = Color(0xFF013334)
        val orange50 = Color(0xFFFFF4EA)
        val orange100 = Color(0xFFFFE6D4)
        val orange200 = Color(0xFFFFCDB0)
        val orange300 = Color(0xFFFEAC83)
        val orange400 = Color(0xFFFF8048)
        val orange500 = Color(0xFFE9612B)
        val orange600 = Color(0xFFC44729)
        val orange700 = Color(0xFF9D381F)
        val orange800 = Color(0xFF792A15)
        val orange900 = Color(0xFF5A200F)
        val magenta50 = Color(0xFFFFF1F6)
        val magenta100 = Color(0xFFFFE2EC)
        val magenta200 = Color(0xFFFFC5DA)
        val magenta300 = Color(0xFFFF94BD)
        val magenta400 = Color(0xFFF562A2)
        val magenta500 = Color(0xFFDC3386)
        val magenta600 = Color(0xFFBC1E72)
        val magenta700 = Color(0xFF991A5E)
        val magenta800 = Color(0xFF751548)
        val magenta900 = Color(0xFF570E34)
        val red50 = Color(0xFFFFF2F1)
        val red100 = Color(0xFFFFE4E2)
        val red200 = Color(0xFFFECAC8)
        val red300 = Color(0xFFFFA5A2)
        val red400 = Color(0xFFF97676)
        val red500 = Color(0xFFE6424C)
        val red600 = Color(0xFFBE192F)
        val red700 = Color(0xFF991425)
        val red800 = Color(0xFF77111C)
        val red900 = Color(0xFF551015)
        val neutral0 = Color(0xFFFFFFFF)
        val neutral25 = Color(0xFFFFFBF5)
        val neutral50 = Color(0xFFF8F2EB)
        val neutral100 = Color(0xFFF1EAE1)
        val neutral200 = Color(0xFFE6DED4)
        val neutral300 = Color(0xFFB7BFC7)
        val neutral400 = Color(0xFF8F99A6)
        val neutral500 = Color(0xFF6E7C8C)
        val neutral600 = Color(0xFF53657A)
        val neutral700 = Color(0xFF3C526B)
        val neutral800 = Color(0xFF284361)
        val neutral900 = Color(0xFF123356)
    }

    object Colors {
        object Background {
            val page = Color(0xFFFFFBF5)
        }
        object Surface {
            val default = Color(0xFFFFFFFF)
            val sunken = Color(0xFFF8F2EB)
            val brandSoft = Color(0xFFECFAFA)
            val signatureSoft = Color(0xFFF9F9DE)
            val accentSoft = Color(0xFFFFF4EA)
            val sparkSoft = Color(0xFFFFF1F6)
            val dangerSoft = Color(0xFFFFF2F1)
            val deep = Color(0xFF751548)
        }
        object Text {
            val default = Color(0xFF123356)
            val muted = Color(0xFF3C526B)
            val subtle = Color(0xFF53657A)
            val disabled = Color(0xFF6E7C8C)
            val inverse = Color(0xFFFFFFFF)
            val link = Color(0xFF105E60)
            val linkHover = Color(0xFF034748)
            val brand = Color(0xFF105E60)
            val accent = Color(0xFF9D381F)
            val spark = Color(0xFF991A5E)
            val deep = Color(0xFF751548)
            val danger = Color(0xFFBE192F)
        }
        object Border {
            val default = Color(0xFFE6DED4)
            val strong = Color(0xFFB7BFC7)
            val input = Color(0xFF6E7C8C)
            val focus = Color(0xFF1E7779)
            val danger = Color(0xFFBE192F)
        }
        object Primary {
            val fill = Color(0xFF1E7779)
            val fillHover = Color(0xFF105E60)
            val fillPressed = Color(0xFF105E60)
            val edge = Color(0xFF034748)
            val on = Color(0xFFFFFFFF)
            val soft = Color(0xFFD7F4F4)
            val onSoft = Color(0xFF034748)
        }
        object Signature {
            val fill = Color(0xFFCED534)
            val fillHover = Color(0xFFB9C216)
            val edge = Color(0xFF9AA916)
            val on = Color(0xFF123356)
            val soft = Color(0xFFF2F3BD)
            val onSoft = Color(0xFF123356)
        }
        object Accent {
            val fill = Color(0xFFFF8048)
            val fillHover = Color(0xFFFEAC83)
            val edge = Color(0xFFC44729)
            val on = Color(0xFF123356)
            val soft = Color(0xFFFFF4EA)
            val onSoft = Color(0xFF9D381F)
        }
        object Spark {
            val fill = Color(0xFFBC1E72)
            val fillHover = Color(0xFF991A5E)
            val edge = Color(0xFF751548)
            val on = Color(0xFFFFFFFF)
            val soft = Color(0xFFFFF1F6)
            val onSoft = Color(0xFF991A5E)
        }
        object Danger {
            val fill = Color(0xFFBE192F)
            val fillHover = Color(0xFF991425)
            val on = Color(0xFFFFFFFF)
            val soft = Color(0xFFFFF2F1)
            val onSoft = Color(0xFF991425)
        }
        object Disabled {
            val fill = Color(0xFFF1EAE1)
            val on = Color(0xFF6E7C8C)
        }
        object Feedback {
            object Correct {
                val fill = Color(0xFFCED534)
                val on = Color(0xFF123356)
                val surface = Color(0xFFF9F9DE)
                val border = Color(0xFFB9C216)
                val icon = Color(0xFF105E60)
                val text = Color(0xFF034748)
            }
            object Partial {
                val fill = Color(0xFFFF8048)
                val on = Color(0xFF123356)
                val surface = Color(0xFFFFF4EA)
                val border = Color(0xFFFF8048)
                val icon = Color(0xFF9D381F)
                val text = Color(0xFF9D381F)
            }
            object Wrong {
                val fill = Color(0xFFE6DED4)
                val on = Color(0xFF123356)
                val surface = Color(0xFFF8F2EB)
                val border = Color(0xFFB7BFC7)
                val icon = Color(0xFF53657A)
                val text = Color(0xFF3C526B)
            }
        }
        object Readiness {
            object OnTrack {
                val fill = Color(0xFF1E7779)
                val surface = Color(0xFFECFAFA)
                val text = Color(0xFF034748)
            }
            object NeedsAttention {
                val fill = Color(0xFFFF8048)
                val surface = Color(0xFFFFF4EA)
                val text = Color(0xFF9D381F)
            }
            object NotStarted {
                val fill = Color(0xFFB7BFC7)
                val surface = Color(0xFFF8F2EB)
                val text = Color(0xFF53657A)
            }
        }
        object Progress {
            val track = Color(0xFFF1EAE1)
            val fill = Color(0xFF1E7779)
            val reward = Color(0xFFCED534)
        }
        object Reward {
            object Credits {
                val fill = Color(0xFFFF8048)
                val on = Color(0xFF123356)
            }
            object Streak {
                val fill = Color(0xFFE9612B)
                val on = Color(0xFF123356)
            }
            object Badge {
                val fill = Color(0xFFBC1E72)
                val on = Color(0xFFFFFFFF)
            }
            val glow = Color(0xFFE4E786)
            val text = Color(0xFF9D381F)
            val creditsSurface = Color(0xFFFFE6D4)
        }
        object Inverse {
            val surface = Color(0xFF123356)
            val text = Color(0xFFFFFFFF)
            val action = Color(0xFFB5E6E6)
            val icon = Color(0xFFCED534)
        }
        object Overlay {
            val scrim = Color(red = 18, green = 51, blue = 86, alpha = 122)
        }
    }

    object Radius {
        val xs = 4.dp
        val sm = 8.dp
        val md = 10.dp
        val lg = 12.dp
        val xl = 16.dp
        val xxl = 24.dp
        val pill = 999.dp
    }

    object Space {
        val S0 = 0.dp
        val S1 = 4.dp
        val S2 = 8.dp
        val S3 = 12.dp
        val S4 = 16.dp
        val S5 = 20.dp
        val S6 = 24.dp
        val S8 = 32.dp
        val S10 = 40.dp
        val S12 = 48.dp
        val S16 = 64.dp
    }

    object Registers {
        object Child {
            object Type {
                object Display {
                    val family = FontRole.Display
                    val size = 34.sp
                    val lineHeight = 42.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(600)
                }
                object H1 {
                    val family = FontRole.Display
                    val size = 28.sp
                    val lineHeight = 36.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(600)
                }
                object H2 {
                    val family = FontRole.Text
                    val size = 24.sp
                    val lineHeight = 32.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(800)
                }
                object Question {
                    val family = FontRole.Text
                    val size = 26.sp
                    val lineHeight = 36.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(800)
                }
                object BodyLg {
                    val family = FontRole.Text
                    val size = 20.sp
                    val lineHeight = 30.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(400)
                }
                object Body {
                    val family = FontRole.Text
                    val size = 18.sp
                    val lineHeight = 28.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(400)
                }
                object Button {
                    val family = FontRole.Text
                    val size = 20.sp
                    val lineHeight = 24.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(800)
                }
                object Label {
                    val family = FontRole.Text
                    val size = 16.sp
                    val lineHeight = 22.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(700)
                }
            }
            val tapTarget = 56.dp
            object Radius {
                val card = 24.dp
                val button = 999.dp
                val choice = 999.dp
                val input = 16.dp
            }
            object Elevation {
                val style = "tactile"
                val edge = 4.dp
                val edgePressed = 1.dp
            }
            object Border {
                val width = 0.dp
            }
            val colourEmphasis = "Teal structure; lime, orange and magenta turned up for feedback, rewards and celebrations"
            object Focus {
                val ringWidth = 3.dp
                val ringOffset = 2.dp
                val color = Color(0xFF1E7779)
            }
        }
        object Parent {
            object Type {
                object Display {
                    val family = FontRole.Display
                    val size = 40.sp
                    val lineHeight = 44.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(600)
                }
                object H1 {
                    val family = FontRole.Display
                    val size = 24.sp
                    val lineHeight = 32.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(600)
                }
                object H2 {
                    val family = FontRole.Display
                    val size = 20.sp
                    val lineHeight = 28.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(400)
                }
                object H3 {
                    val family = FontRole.Text
                    val size = 18.sp
                    val lineHeight = 24.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(700)
                }
                object Body {
                    val family = FontRole.Text
                    val size = 16.sp
                    val lineHeight = 24.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(400)
                }
                object Small {
                    val family = FontRole.Text
                    val size = 14.sp
                    val lineHeight = 20.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(400)
                }
                object Button {
                    val family = FontRole.Text
                    val size = 16.sp
                    val lineHeight = 20.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(700)
                }
                object Label {
                    val family = FontRole.Text
                    val size = 14.sp
                    val lineHeight = 20.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(600)
                }
                object Caption {
                    val family = FontRole.Text
                    val size = 13.sp
                    val lineHeight = 18.sp
                    val weight = androidx.compose.ui.text.font.FontWeight(600)
                }
            }
            val tapTarget = 44.dp
            object Radius {
                val card = 12.dp
                val button = 10.dp
                val choice = 10.dp
                val input = 10.dp
            }
            object Elevation {
                val style = "subtle"
            }
            object Border {
                val width = 1.dp
                val color = Color(0xFFE6DED4)
            }
            val colourEmphasis = "Teal-led and calm; lime for the offer and highlights; orange only for 'needs attention'"
            object Focus {
                val ringWidth = 2.dp
                val ringOffset = 2.dp
                val color = Color(0xFF1E7779)
            }
        }
    }

    object Components {
        object Button {
            object Child {
                val radius = 999.dp
                object Height {
                    val lg = 64.dp
                    val md = 56.dp
                }
                object PaddingX {
                    val lg = 36.dp
                    val md = 28.dp
                }
                val iconSize = 56.dp
                val gap = 10.dp
                val fontSize = 20.sp
                val fontWeight = androidx.compose.ui.text.font.FontWeight(800)
                val borderWidth = 2.dp
                val edge = 4.dp
                val edgePressed = 1.dp
                object Variant {
                    object Primary {
                        val fill = Color(0xFF1E7779)
                        val fillHover = Color(0xFF105E60)
                        val fillPressed = Color(0xFF105E60)
                        val on = Color(0xFFFFFFFF)
                        val edge = Color(0xFF034748)
                    }
                    object Signature {
                        val fill = Color(0xFFCED534)
                        val fillHover = Color(0xFFB9C216)
                        val fillPressed = Color(0xFFB9C216)
                        val on = Color(0xFF123356)
                        val edge = Color(0xFF9AA916)
                    }
                    object Secondary {
                        val fill = Color(0xFFFFFFFF)
                        val fillHover = Color(0xFFF8F2EB)
                        val fillPressed = Color(0xFFF8F2EB)
                        val on = Color(0xFF123356)
                        val edge = Color(0xFFE6DED4)
                        val border = Color(0xFFE6DED4)
                    }
                    object Spark {
                        val fill = Color(0xFFBC1E72)
                        val fillHover = Color(0xFF991A5E)
                        val fillPressed = Color(0xFF991A5E)
                        val on = Color(0xFFFFFFFF)
                        val edge = Color(0xFF751548)
                    }
                    object Ghost {
                        val fill = Color.Transparent
                        val fillHover = Color(0xFFF8F2EB)
                        val fillPressed = Color(0xFFF8F2EB)
                        val on = Color(0xFF53657A)
                    }
                }
                object Disabled {
                    val fill = Color(0xFFF1EAE1)
                    val on = Color(0xFF6E7C8C)
                }
            }
            object Parent {
                val radius = 10.dp
                object Height {
                    val lg = 52.dp
                    val md = 44.dp
                }
                object PaddingX {
                    val lg = 24.dp
                    val md = 18.dp
                }
                val iconSize = 44.dp
                val gap = 8.dp
                object FontSize {
                    val lg = 17.sp
                    val md = 16.sp
                }
                object FontWeight {
                    val lg = androidx.compose.ui.text.font.FontWeight(800)
                    val md = androidx.compose.ui.text.font.FontWeight(700)
                }
                val borderWidth = 1.dp
                object Variant {
                    object Primary {
                        val fill = Color(0xFF1E7779)
                        val fillHover = Color(0xFF105E60)
                        val on = Color(0xFFFFFFFF)
                    }
                    object Secondary {
                        val fill = Color(0xFFFFFFFF)
                        val fillHover = Color(0xFFF8F2EB)
                        val on = Color(0xFF123356)
                        val border = Color(0xFFB7BFC7)
                    }
                    object Tonal {
                        val fill = Color(0xFFD7F4F4)
                        val fillHover = Color(0xFFD7F4F4)
                        val on = Color(0xFF034748)
                    }
                    object Tertiary {
                        val fill = Color.Transparent
                        val fillHover = Color(0xFFF8F2EB)
                        val on = Color(0xFF105E60)
                    }
                    object Danger {
                        val fill = Color(0xFFBE192F)
                        val fillHover = Color(0xFF991425)
                        val on = Color(0xFFFFFFFF)
                    }
                    object Signature {
                        val fill = Color(0xFFCED534)
                        val fillHover = Color(0xFFB9C216)
                        val on = Color(0xFF123356)
                    }
                }
                object Disabled {
                    val fill = Color(0xFFF1EAE1)
                    val on = Color(0xFF6E7C8C)
                }
            }
        }
        object AnswerChoice {
            val minHeight = 76.dp
            val radius = 999.dp
            val borderWidth = 2.dp
            val edge = 4.dp
            val paddingLeft = 14.dp
            val paddingRight = 24.dp
            val gap = 16.dp
            val fontSize = 22.sp
            val fontWeight = androidx.compose.ui.text.font.FontWeight(800)
            val badgeSize = 46.dp
            val badgeFontSize = 18.sp
            val badgeFontWeight = androidx.compose.ui.text.font.FontWeight(900)
            val dimmedOpacity = 0.5f
            object State {
                object Idle {
                    val fill = Color(0xFFFFFFFF)
                    val on = Color(0xFF123356)
                    val border = Color(0xFFE6DED4)
                    val badgeFill = Color(0xFFF8F2EB)
                    val badgeOn = Color(0xFF53657A)
                }
                object Correct {
                    val fill = Color(0xFFF2F3BD)
                    val on = Color(0xFF123356)
                    val border = Color(0xFF9AA916)
                    val badgeFill = Color(0xFFCED534)
                    val badgeOn = Color(0xFF123356)
                }
                object NotYet {
                    val fill = Color(0xFFF1EAE1)
                    val on = Color(0xFF3C526B)
                    val border = Color(0xFF6E7C8C)
                    val badgeFill = Color(0xFF6E7C8C)
                    val badgeOn = Color(0xFFFFFFFF)
                }
                object Dimmed {
                    val fill = Color(0xFFFFFFFF)
                    val on = Color(0xFF123356)
                    val border = Color(0xFFE6DED4)
                    val badgeFill = Color(0xFFF8F2EB)
                    val badgeOn = Color(0xFF53657A)
                }
            }
        }
        object FeedbackPanel {
            val radius = 24.dp
            val paddingY = 24.dp
            val paddingX = 28.dp
            val gap = 16.dp
            val badgeSize = 52.dp
            val titleSize = 26.sp
            val titleWeight = androidx.compose.ui.text.font.FontWeight(900)
            val bodySize = 19.sp
            object Kind {
                object Correct {
                    val surface = Color(0xFFF9F9DE)
                    val badgeFill = Color(0xFFCED534)
                    val badgeIcon = Color(0xFF123356)
                    val title = Color(0xFF034748)
                    val body = Color(0xFF123356)
                }
                object Partial {
                    val surface = Color(0xFFFFF4EA)
                    val badgeFill = Color(0xFFFF8048)
                    val badgeIcon = Color(0xFF123356)
                    val title = Color(0xFF9D381F)
                    val body = Color(0xFF123356)
                }
                object NotYet {
                    val surface = Color(0xFFF8F2EB)
                    val badgeFill = Color(0xFFFFFFFF)
                    val badgeBorder = Color(0xFFB7BFC7)
                    val badgeIcon = Color(0xFF53657A)
                    val title = Color(0xFF123356)
                    val body = Color(0xFF3C526B)
                }
            }
        }
        object Input {
            object Parent {
                val height = 48.dp
                val radius = 10.dp
                val paddingX = 14.dp
                val fontSize = 16.sp
                val borderWidth = 1.dp
                val border = Color(0xFF6E7C8C)
                val fill = Color(0xFFFFFFFF)
                val focusBorderWidth = 2.dp
                val focusBorder = Color(0xFF1E7779)
                val focusHalo = 3.dp
                val focusHaloColor = Color(0xFFD7F4F4)
                val errorBorder = Color(0xFFBE192F)
                val errorText = Color(0xFFBE192F)
            }
            object Child {
                val height = 64.dp
                val radius = 16.dp
                val paddingX = 20.dp
                val fontSize = 22.sp
                val fontWeight = androidx.compose.ui.text.font.FontWeight(700)
                val borderWidth = 2.dp
                val border = Color(0xFFB7BFC7)
                val fill = Color(0xFFFFFFFF)
                val focusBorder = Color(0xFF1E7779)
                val focusHalo = 4.dp
                val focusHaloColor = Color(0xFFD7F4F4)
            }
        }
        object Card {
            object Parent {
                val radius = 12.dp
                val padding = 20.dp
                val borderWidth = 1.dp
                val border = Color(0xFFE6DED4)
                val fill = Color(0xFFFFFFFF)
            }
            object Child {
                val radius = 24.dp
                val padding = 24.dp
                val fill = Color(0xFFECFAFA)
            }
        }
        object ReadinessPill {
            val radius = 999.dp
            val paddingY = 6.dp
            val paddingX = 12.dp
            val fontSize = 14.sp
            val fontWeight = androidx.compose.ui.text.font.FontWeight(800)
            val dotSize = 10.dp
            object Compact {
                val paddingY = 4.dp
                val paddingX = 10.dp
                val fontSize = 13.sp
                val dotSize = 8.dp
            }
            object State {
                object OnTrack {
                    val surface = Color(0xFFECFAFA)
                    val text = Color(0xFF034748)
                    val dot = Color(0xFF1E7779)
                }
                object NeedsAttention {
                    val surface = Color(0xFFFFF4EA)
                    val text = Color(0xFF9D381F)
                    val dot = Color(0xFFFF8048)
                }
                object NotStarted {
                    val surface = Color(0xFFF8F2EB)
                    val text = Color(0xFF53657A)
                    val dot = Color(0xFFB7BFC7)
                    val border = Color(0xFFE6DED4)
                }
            }
        }
        object Tag {
            val radius = 8.dp
            val paddingY = 4.dp
            val paddingX = 10.dp
            val fontSize = 13.sp
            val fontWeight = androidx.compose.ui.text.font.FontWeight(800)
            object Tone {
                object Neutral {
                    val fill = Color(0xFFF8F2EB)
                    val on = Color(0xFF3C526B)
                }
                object New {
                    val fill = Color(0xFFF2F3BD)
                    val on = Color(0xFF123356)
                }
                object Soon {
                    val fill = Color(0xFFFFF1F6)
                    val on = Color(0xFF991A5E)
                }
                object Ok {
                    val fill = Color(0xFFD7F4F4)
                    val on = Color(0xFF034748)
                }
                object Attention {
                    val fill = Color(0xFFFFF4EA)
                    val on = Color(0xFF9D381F)
                }
                object Problem {
                    val fill = Color(0xFFFFF2F1)
                    val on = Color(0xFF991425)
                }
            }
        }
        object SubjectChip {
            val radius = 999.dp
            val paddingY = 6.dp
            val paddingX = 14.dp
            val fontSize = 16.sp
            val fontWeight = androidx.compose.ui.text.font.FontWeight(800)
            val fill = Color(0xFFD7F4F4)
            val on = Color(0xFF034748)
        }
        object CreditsCounter {
            val height = 44.dp
            val radius = 999.dp
            val paddingX = 16.dp
            val fontSize = 18.sp
            val fontWeight = androidx.compose.ui.text.font.FontWeight(900)
            val fill = Color(0xFFFFE6D4)
            val iconFill = Color(0xFFFF8048)
            val iconEdge = Color(0xFF9D381F)
        }
        object ProgressBar {
            val radius = 999.dp
            object Height {
                val child = 16.dp
                val parent = 8.dp
            }
            val track = Color(0xFFF1EAE1)
            val fill = Color(0xFF1E7779)
            val reward = Color(0xFFCED534)
        }
        object QuestionDot {
            val size = 28.dp
            val gap = 8.dp
            val currentBorder = 3.dp
        }
        object Alert {
            val radius = 12.dp
            val padding = 16.dp
            val gap = 12.dp
            val borderWidth = 1.dp
            object Kind {
                object Info {
                    val surface = Color(0xFFECFAFA)
                    val border = Color(0xFFB5E6E6)
                    val icon = Color(0xFF105E60)
                    val title = Color(0xFF034748)
                }
                object Success {
                    val surface = Color(0xFFF9F9DE)
                    val border = Color(0xFFB9C216)
                    val icon = Color(0xFF105E60)
                    val title = Color(0xFF034748)
                }
                object Warning {
                    val surface = Color(0xFFFFF4EA)
                    val border = Color(0xFFFF8048)
                    val icon = Color(0xFF9D381F)
                    val title = Color(0xFF9D381F)
                }
                object Danger {
                    val surface = Color(0xFFFFF2F1)
                    val border = Color(0xFFBE192F)
                    val icon = Color(0xFFBE192F)
                    val title = Color(0xFF991425)
                }
            }
        }
        object SegmentedControl {
            val height = 44.dp
            val padding = 4.dp
            val gap = 4.dp
            val radius = 12.dp
            val itemRadius = 8.dp
            val paddingX = 16.dp
            val fontSize = 15.sp
            val fontWeight = androidx.compose.ui.text.font.FontWeight(700)
            val fill = Color(0xFFF8F2EB)
            val text = Color(0xFF3C526B)
            object Active {
                val fill = Color(0xFFFFFFFF)
                val text = Color(0xFF123356)
                val fontWeight = androidx.compose.ui.text.font.FontWeight(800)
                val shadow = "sm"
            }
        }
        object Table {
            val radius = 12.dp
            val borderWidth = 1.dp
            val border = Color(0xFFE6DED4)
            val fill = Color(0xFFFFFFFF)
            val captionFontSize = 20.sp
            val fontSize = 15.sp
            val cellPaddingY = 14.dp
            val cellPaddingX = 20.dp
            object Header {
                val fill = Color(0xFFF8F2EB)
                val text = Color(0xFF3C526B)
                val fontSize = 13.sp
                val fontWeight = androidx.compose.ui.text.font.FontWeight(800)
                val paddingY = 10.dp
            }
            val rowBorder = Color(0xFFE6DED4)
            val emptyText = Color(0xFF53657A)
        }
        object TopBar {
            val paddingY = 14.dp
            val paddingX = 20.dp
            val gap = 28.dp
            val logoHeight = 32.dp
            val fill = Color(0xFFFFFFFF)
            val border = Color(0xFFE6DED4)
            object Link {
                val height = 44.dp
                val paddingX = 12.dp
                val radius = 8.dp
                val fontSize = 16.sp
                val fontWeight = androidx.compose.ui.text.font.FontWeight(700)
                val text = Color(0xFF3C526B)
                val activeFill = Color(0xFFD7F4F4)
                val activeText = Color(0xFF034748)
                val activeFontWeight = androidx.compose.ui.text.font.FontWeight(800)
            }
        }
        object Toast {
            val radius = 12.dp
            val paddingY = 12.dp
            val paddingX = 18.dp
            val gap = 14.dp
            val surface = Color(0xFF123356)
            val text = Color(0xFFFFFFFF)
            val action = Color(0xFFB5E6E6)
            val icon = Color(0xFFCED534)
            val shadow = "lg"
            val durationMs = 5000
            val placement = "bottom-center"
        }
        object Tooltip {
            val radius = 8.dp
            val paddingY = 8.dp
            val paddingX = 12.dp
            val fontSize = 14.sp
            val maxWidth = 200.dp
            val surface = Color(0xFF123356)
            val text = Color(0xFFFFFFFF)
        }
        object Dialog {
            val radius = 16.dp
            val padding = 24.dp
            val maxWidth = 420.dp
            val shadow = "lg"
            val scrim = Color(red = 18, green = 51, blue = 86, alpha = 122)
        }
        object Switch {
            val width = 52.dp
            val height = 32.dp
            val thumb = 26.dp
            val on = Color(0xFF1E7779)
            val off = Color(0xFFB7BFC7)
        }
        object Tabs {
            val height = 48.dp
            val indicator = 3.dp
            val active = Color(0xFF1E7779)
        }
        object BottomBar {
            val itemHeight = 64.dp
            val radius = 24.dp
            val itemRadius = 16.dp
            val maxItems = 3
        }
    }
}
