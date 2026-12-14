package za.co.slaag.detekt

import io.gitlab.arturbosch.detekt.test.lint
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Test

class RawBrandValueTest {
    private val rule = RawBrandValue()

    @Test
    fun `reports raw colours`() {
        val findings = rule.lint(
            """
            val a = Color(0xFF1E7779)
            val b = Color(red = 18, green = 51, blue = 86, alpha = 122)
            """.trimIndent(),
        )
        assertEquals(2, findings.size)
    }

    @Test
    fun `reports raw dp and sp`() {
        val findings = rule.lint(
            """
            val padding = 16.dp
            val size = 20.sp
            val offset = -4.dp
            """.trimIndent(),
        )
        assertEquals(3, findings.size)
    }

    @Test
    fun `allows tokens`() {
        val findings = rule.lint(
            """
            val fill = SlaagTheme.colors.primaryFill
            val padding = BrandTokens.Space.S4
            val copy = fill.copy(alpha = 0.5f)
            val half = BrandTokens.Space.S4 / 2
            """.trimIndent(),
        )
        assertEquals(0, findings.size)
    }
}
