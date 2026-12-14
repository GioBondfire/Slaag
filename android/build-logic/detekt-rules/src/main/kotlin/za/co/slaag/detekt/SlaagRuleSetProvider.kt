package za.co.slaag.detekt

import io.gitlab.arturbosch.detekt.api.Config
import io.gitlab.arturbosch.detekt.api.RuleSet
import io.gitlab.arturbosch.detekt.api.RuleSetProvider

/** The "slaag" rule set; enable its rules in android/config/detekt.yml. */
class SlaagRuleSetProvider : RuleSetProvider {
    override val ruleSetId: String = "slaag"
    override fun instance(config: Config): RuleSet = RuleSet(ruleSetId, listOf(RawBrandValue(config)))
}
