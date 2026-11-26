import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import am from '@/i18n/locales/am.json';
import en from '@/i18n/locales/en.json';
import om from '@/i18n/locales/om.json';
import type { LanguageCode } from '@/types/domain';

export const resources = {
  en: { translation: en },
  om: { translation: om },
  am: { translation: am },
} as const;

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: 'om',
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
  });
}

export function changeAppLanguage(language: LanguageCode): Promise<unknown> {
  return i18n.changeLanguage(language);
}

export default i18n;
