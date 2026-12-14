package za.co.slaag.detekt

import io.gitlab.arturbosch.detekt.api.CodeSmell
import io.gitlab.arturbosch.detekt.api.Config
import io.gitlab.arturbosch.detekt.api.Debt
import io.gitlab.arturbosch.detekt.api.Entity
import io.gitlab.arturbosch.detekt.api.Issue
import io.gitlab.arturbosch.detekt.api.Rule
import io.gitlab.arturbosch.detekt.api.Severity
import org.jetbrains.kotlin.psi.KtCallExpression
import org.jetbrains.kotlin.psi.KtConstantExpression
import org.jetbrains.kotlin.psi.KtDotQualifiedExpression
import org.jetbrains.kotlin.psi.KtNameReferenceExpression
import org.jetbrains.kotlin.psi.KtPrefixExpression

/**
 * Reports raw brand values in Compose code: `Color(0xFF1E7779)`, `Color(red = …)` and `16.dp` / `20.sp`.
 * Colours and sizes come from the generated `BrandTokens` (packages/brands/<brand>.json → build-compose.mjs)
 * through `SlaagTheme` and the :designsystem components. The generated file itself is excluded in detekt.yml.
 */
class RawBrandValue(config: Config = Config.empty) : Rule(config) {
    override val issue = Issue(
        id = "RawBrandValue",
        severity = Severity.Style,
        description = "Use a brand token (SlaagTheme / BrandTokens) or a :designsystem component instead of a raw colour or size.",
        debt = Debt.FIVE_MINS,
    )

    override fun visitCallExpression(expression: KtCallExpression) {
        super.visitCallExpression(expression)
        val callee = (expression.calleeExpression as? KtNameReferenceExpression)?.getReferencedName()
        if (callee == "Color" && expression.valueArguments.isNotEmpty() &&
            expression.valueArguments.all { it.getArgumentExpression().isNumber() }
        ) {
            report(expression, "Raw colour ${expression.text}: use a colour from SlaagTheme.colors.")
        }
    }

    override fun visitDotQualifiedExpression(expression: KtDotQualifiedExpression) {
        super.visitDotQualifiedExpression(expression)
        val unit = (expression.selectorExpression as? KtNameReferenceExpression)?.getReferencedName()
        if ((unit == "dp" || unit == "sp") && expression.receiverExpression.isNumber()) {
            report(expression, "Raw size ${expression.text}: use a size from BrandTokens (Space, Radius, Components, Registers).")
        }
    }

    private fun report(expression: org.jetbrains.kotlin.psi.KtExpression, message: String) =
        report(CodeSmell(issue, Entity.from(expression), message))

    private fun org.jetbrains.kotlin.psi.KtExpression?.isNumber(): Boolean = when (this) {
        is KtConstantExpression -> true
        is KtPrefixExpression -> baseExpression.isNumber()
        else -> false
    }
}
