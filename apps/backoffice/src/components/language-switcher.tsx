import { SegmentedControl } from "@slaag/ui";
import { m } from "../paraglide/messages.js";
import { getLocale, type Locale, locales, setLocale } from "../paraglide/runtime.js";

/** Each language in its own name ("Afrikaans", "English"), from Intl, so there is no text to translate. */
const ownName = (locale: Locale) => {
  const name = new Intl.DisplayNames([locale], { type: "language" }).of(locale) ?? locale;
  return name.charAt(0).toLocaleUpperCase(locale) + name.slice(1);
};

/**
 * Switches the back office's language: Paraglide stores the choice in its cookie and reloads the
 * page, so the server renders it in the new language (assumption 63a).
 */
export function LanguageSwitcher() {
  return (
    <SegmentedControl
      label={m.bo_language_label()}
      labelHidden
      value={getLocale()}
      onChange={(locale) => setLocale(locale)}
      options={locales.map((locale) => ({ value: locale, label: ownName(locale) }))}
    />
  );
}
