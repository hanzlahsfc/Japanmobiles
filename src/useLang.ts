import { useStore } from './store'
import { dict, type Lang, type TKey } from './i18n'
import { useCallback } from 'react'

export function useLang(): { lang: Lang; t: (k: TKey) => string; rtl: boolean } {
  const lang = useStore((s) => s.settings.language) as Lang
  return {
    lang,
    rtl: lang === 'ur',
    t: useCallback((k: TKey) => dict[lang][k], [lang]),
  }
}
