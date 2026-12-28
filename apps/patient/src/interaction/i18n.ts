import type { CareMode, RequestStatus } from '@blinkbridge/shared';

export type AppLang = 'en' | 'hi' | 'mr';

export const LANG_LABELS: Record<AppLang, string> = {
  en: 'English',
  hi: 'हिन्दी',
  mr: 'मराठी'
};

export function getSavedLang(): AppLang {
  if (typeof window === 'undefined') return 'en';
  const saved = window.localStorage.getItem('blinkbridge.lang');
  if (saved === 'hi' || saved === 'mr' || saved === 'en') return saved;
  return 'en';
}

export function saveLang(lang: AppLang): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem('blinkbridge.lang', lang);
  }
}

interface LocalizedPair {
  label: string;
  spoken: string;
}

const MENU_I18N: Record<string, Record<AppLang, LocalizedPair>> = {
  help: {
    en: { label: 'Help', spoken: 'Help' },
    hi: { label: 'मदद', spoken: 'मदद' },
    mr: { label: 'मदत', spoken: 'मदत' }
  },
  yes_no: {
    en: { label: 'Yes / No', spoken: 'Yes or No' },
    hi: { label: 'हाँ / नहीं', spoken: 'हाँ या नहीं' },
    mr: { label: 'हो / नाही', spoken: 'हो किंवा नाही' }
  },
  needs: {
    en: { label: 'Needs', spoken: 'Needs' },
    hi: { label: 'ज़रूरत', spoken: 'ज़रूरतें' },
    mr: { label: 'गरजा', spoken: 'गरजा' }
  },
  pain: {
    en: { label: 'Pain', spoken: 'Pain' },
    hi: { label: 'दर्द', spoken: 'दर्द' },
    mr: { label: 'वेदना', spoken: 'वेदना' }
  },
  home: {
    en: { label: 'Home Control', spoken: 'Home control' },
    hi: { label: 'होम कंट्रोल', spoken: 'होम कंट्रोल' },
    mr: { label: 'होम कंट्रोल', spoken: 'होम कंट्रोल' }
  },
  ward_care: {
    en: { label: 'Ward Care', spoken: 'Ward care' },
    hi: { label: 'वार्ड देखभाल', spoken: 'वार्ड देखभाल' },
    mr: { label: 'वॉर्ड काळजी', spoken: 'वॉर्ड काळजी' }
  },
  rest: {
    en: { label: 'Rest', spoken: 'Rest' },
    hi: { label: 'आराम', spoken: 'आराम' },
    mr: { label: 'विश्रांती', spoken: 'विश्रांती' }
  },
  yes: {
    en: { label: 'Yes', spoken: 'Yes' },
    hi: { label: 'हाँ', spoken: 'हाँ' },
    mr: { label: 'हो', spoken: 'हो' }
  },
  no: {
    en: { label: 'No', spoken: 'No' },
    hi: { label: 'नहीं', spoken: 'नहीं' },
    mr: { label: 'नाही', spoken: 'नाही' }
  },
  water: {
    en: { label: 'Water', spoken: 'Water' },
    hi: { label: 'पानी', spoken: 'पानी' },
    mr: { label: 'पाणी', spoken: 'पाणी' }
  },
  toilet: {
    en: { label: 'Toilet', spoken: 'Toilet' },
    hi: { label: 'शौचालय', spoken: 'शौचालय' },
    mr: { label: 'शौचालय', spoken: 'शौचालय' }
  },
  change_position: {
    en: { label: 'Position', spoken: 'Change position' },
    hi: { label: 'करवट बदलें', spoken: 'करवट बदलें' },
    mr: { label: 'कुशी बदला', spoken: 'कुशी बदला' }
  },
  too_hot: {
    en: { label: 'Too hot', spoken: 'Too hot' },
    hi: { label: 'बहुत गर्मी', spoken: 'बहुत गर्मी लग रही है' },
    mr: { label: 'खूप गरम', spoken: 'खूप गरम होत आहे' }
  },
  too_cold: {
    en: { label: 'Too cold', spoken: 'Too cold' },
    hi: { label: 'बहुत ठंड', spoken: 'बहुत ठंड लग रही है' },
    mr: { label: 'खूप थंडी', spoken: 'खूप थंडी वाजत आहे' }
  },
  back: {
    en: { label: 'Back', spoken: 'Back' },
    hi: { label: 'वापस', spoken: 'वापस' },
    mr: { label: 'मागे', spoken: 'मागे' }
  },
  head: {
    en: { label: 'Head', spoken: 'Head pain' },
    hi: { label: 'सिर', spoken: 'सिर में दर्द' },
    mr: { label: 'डोके', spoken: 'डोक्यात वेदना' }
  },
  chest: {
    en: { label: 'Chest', spoken: 'Chest pain' },
    hi: { label: 'छाती', spoken: 'छाती में दर्द' },
    mr: { label: 'छाती', spoken: 'छातीत वेदना' }
  },
  stomach: {
    en: { label: 'Stomach', spoken: 'Stomach pain' },
    hi: { label: 'पेट', spoken: 'पेट में दर्द' },
    mr: { label: 'पोट', spoken: 'पोटात वेदना' }
  },
  back_pain: {
    en: { label: 'Back', spoken: 'Back pain' },
    hi: { label: 'पीठ', spoken: 'पीठ में दर्द' },
    mr: { label: 'पाठ', spoken: 'पाठीत वेदना' }
  },
  arm: {
    en: { label: 'Arm', spoken: 'Arm pain' },
    hi: { label: 'बांह', spoken: 'बांह में दर्द' },
    mr: { label: 'हात', spoken: 'हातात वेदना' }
  },
  leg: {
    en: { label: 'Leg', spoken: 'Leg pain' },
    hi: { label: 'पैर', spoken: 'पैर में दर्द' },
    mr: { label: 'पाय', spoken: 'पायात वेदना' }
  },
  little: {
    en: { label: 'Little', spoken: 'A little pain' },
    hi: { label: 'हल्का', spoken: 'हल्का दर्द' },
    mr: { label: 'थोडे', spoken: 'थोड्या वेदना' }
  },
  medium: {
    en: { label: 'Medium', spoken: 'Medium pain' },
    hi: { label: 'मध्यम', spoken: 'मध्यम दर्द' },
    mr: { label: 'मध्यम', spoken: 'मध्यम वेदना' }
  },
  very_bad: {
    en: { label: 'Very bad', spoken: 'Very bad pain' },
    hi: { label: 'बहुत तेज़', spoken: 'बहुत तेज़ दर्द' },
    mr: { label: 'खूप तीव्र', spoken: 'खूप तीव्र वेदना' }
  },
  call_family: {
    en: { label: 'Call family', spoken: 'Call family' },
    hi: { label: 'परिवार को बुलाएँ', spoken: 'परिवार को बुलाएँ' },
    mr: { label: 'कुटुंबाला बोलवा', spoken: 'कुटुंबाला बोलवा' }
  },
  fan_speed_menu: {
    en: { label: 'Fan speed', spoken: 'Fan speed' },
    hi: { label: 'पंखे की गति', spoken: 'पंखे की गति' },
    mr: { label: 'पंख्याचा वेग', spoken: 'पंख्याचा वेग' }
  },
  light_toggle: {
    en: { label: 'Light on/off', spoken: 'Light on or off' },
    hi: { label: 'लाइट चालू/बंद', spoken: 'लाइट चालू या बंद' },
    mr: { label: 'लाईट चालू/बंद', spoken: 'लाईट चालू किंवा बंद' }
  },
  auto_toggle: {
    en: { label: 'Auto rules', spoken: 'Auto rules on or off' },
    hi: { label: 'ऑटो नियम', spoken: 'ऑटो नियम चालू या बंद' },
    mr: { label: 'ऑटो नियम', spoken: 'ऑटो नियम चालू किंवा बंद' }
  },
  buzz_off: {
    en: { label: 'Silence buzzer', spoken: 'Silence buzzer' },
    hi: { label: 'अलार्म बंद करें', spoken: 'अलार्म बंद करें' },
    mr: { label: 'बझर बंद करा', spoken: 'बझर बंद करा' }
  },
  fan_0: {
    en: { label: 'Fan Off', spoken: 'Fan off' },
    hi: { label: 'पंखा बंद', spoken: 'पंखा बंद' },
    mr: { label: 'पंखा बंद', spoken: 'पंखा बंद' }
  },
  fan_1: {
    en: { label: 'Fan Low', spoken: 'Fan low' },
    hi: { label: 'पंखा धीमा', spoken: 'पंखा धीमा' },
    mr: { label: 'पंखा हळू', spoken: 'पंखा हळू' }
  },
  fan_2: {
    en: { label: 'Fan Medium', spoken: 'Fan medium' },
    hi: { label: 'पंखा मध्यम', spoken: 'पंखा मध्यम' },
    mr: { label: 'पंखा मध्यम', spoken: 'पंखा मध्यम' }
  },
  fan_3: {
    en: { label: 'Fan High', spoken: 'Fan high' },
    hi: { label: 'पंखा तेज़', spoken: 'पंखा तेज़' },
    mr: { label: 'पंखा वेगवान', spoken: 'पंखा वेगवान' }
  },
  adjust_bed: {
    en: { label: 'Adjust bed', spoken: 'Adjust bed' },
    hi: { label: 'बेड ठीक करें', spoken: 'बेड ठीक करें' },
    mr: { label: 'बेड समायोजित करा', spoken: 'बेड समायोजित करा' }
  },
  extra_blanket: {
    en: { label: 'Blanket', spoken: 'Extra blanket' },
    hi: { label: 'कंबल', spoken: 'अतिरिक्त कंबल' },
    mr: { label: 'ब्लँकेट', spoken: 'जादा ब्लँकेट' }
  },
  dim_lights: {
    en: { label: 'Dim lights', spoken: 'Dim lights' },
    hi: { label: 'लाइट कम करें', spoken: 'लाइट कम करें' },
    mr: { label: 'लाईट मंद करा', spoken: 'लाईट मंद करा' }
  },
  call_doctor: {
    en: { label: 'Call doctor', spoken: 'Call doctor' },
    hi: { label: 'डॉक्टर को बुलाएँ', spoken: 'डॉक्टर को बुलाएँ' },
    mr: { label: 'डॉक्टरांना बोलवा', spoken: 'डॉक्टरांना बोलवा' }
  }
};

export function getLocalizedMenuText(
  id: string,
  lang: AppLang,
  fallbackLabel: string,
  fallbackSpoken: string
): LocalizedPair {
  return MENU_I18N[id]?.[lang] ?? { label: fallbackLabel, spoken: fallbackSpoken };
}

export function getLocalizedGuidance(
  lang: AppLang,
  stateName: string,
  careMode: CareMode,
  requestStatus?: RequestStatus,
  englishText?: string
): string {
  if (lang === 'en') return englishText ?? '';

  const isHome = careMode === 'home';
  const responderHi = isHome ? 'परिवार' : 'नर्स';
  const responderMr = isHome ? 'कुटुंब' : 'नर्स';

  if (lang === 'hi') {
    switch (stateName) {
      case 'RESTING':
        return 'कॉल करने के लिए दो बार लंबी पलक झपकाएँ।';
      case 'SCANNING':
        return 'जो विकल्प चाहिए उस पर अपनी आँखें थोड़ी देर बंद रखें।';
      case 'CONFIRM':
        return 'भेजने के लिए अपनी आँखें फिर से बंद करें।';
      case 'HELP_COUNTDOWN':
        return 'तुरंत मदद भेजी जा रही है। रद्द करने के लिए आँखें बंद करें।';
      case 'TRACKING':
        if (requestStatus === 'NOT_DELIVERED') return 'आपका संदेश नहीं पहुँचा। फिर से प्रयास हो रहा है।';
        if (requestStatus === 'COMING') return `${responderHi} आ रहे हैं।`;
        if (requestStatus === 'DONE') return 'आपका अनुरोध पूरा हो गया।';
        if (requestStatus === 'RECEIVED') return `${responderHi} को आपका संदेश मिल गया है।`;
        return 'आपका संदेश भेजा गया है। कृपया प्रतीक्षा करें।';
      default:
        return englishText ?? '';
    }
  }

  // Marathi (mr)
  switch (stateName) {
    case 'RESTING':
      return 'बोलवण्यासाठी दोन वेळा थोडा वेळ डोळे मिटा.';
    case 'SCANNING':
      return 'तुम्हाला हवा असलेला पर्याय दिसल्यावर डोळे थोडा वेळ बंद ठेवा.';
    case 'CONFIRM':
      return 'पाठवण्यासाठी पुन्हा डोळे बंद करा.';
    case 'HELP_COUNTDOWN':
      return 'तातडीची मदत पाठवली जात आहे. रद्द करण्यासाठी डोळे बंद करा.';
    case 'TRACKING':
      if (requestStatus === 'NOT_DELIVERED') return 'तुमचा संदेश पोहोचला नाही. पुन्हा प्रयत्न सुरू आहे.';
      if (requestStatus === 'COMING') return `${responderMr} येत आहेत.`;
      if (requestStatus === 'DONE') return 'तुमची विनंती पूर्ण झाली आहे.';
      if (requestStatus === 'RECEIVED') return `${responderMr} यांना तुमचा संदेश मिळाला आहे.`;
      return 'तुमचा संदेश पाठवला आहे. कृपया प्रतीक्षा करा.';
    default:
      return englishText ?? '';
  }
}
