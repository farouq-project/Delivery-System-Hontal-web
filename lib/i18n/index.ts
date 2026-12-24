import id from './id';
import en from './en';

export type Locale = 'id' | 'en';

// Use a mapped type with string leaves so both id and en satisfy it.
type DeepStringify<T> = T extends string
  ? string
  : { readonly [K in keyof T]: DeepStringify<T[K]> };

export type Translations = DeepStringify<typeof id>;

// Both languages must have the same keys (a missing English text fails the type check)
const translations: Record<Locale, Translations> = {
  id: id satisfies Translations,
  en: en satisfies Translations,
};

export function getTranslations(locale: Locale): Translations {
  return translations[locale] ?? translations.id;
}

export { id, en };

/** Fills {name} placeholders: fmt('{n} days ago', { n: 3 }) → '3 days ago'. Unknown names stay as they are. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in vars ? String(vars[key]) : match));
}
