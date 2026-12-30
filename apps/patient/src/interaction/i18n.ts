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

export interface PatientUiStrings {
  modeLabel: string;
  hospitalMode: string;
  homeMode: string;
  cameraSimulated: string;
  cameraFaceLost: string;
  cameraOk: string;
  cameraOff: string;
  serverConnected: string;
  serverOffline: string;
  requestLabel: string;
  requestNone: string;
  watchOn: string;
  watchOff: string;
  holdBlinkSim: string;
  howItWorks: string;
  setup: string;
  nurseConsole: string;
  familyConsole: string;
  picturesVoice: string;
  largeCard: string;
  audioFirst: string;
  motionOn: string;
  motionOff: string;
  hideCamera: string;
  showCamera: string;
  roomOn: string;
  roomOff: string;
  restingTitle: string;
  restingSub: string;
  staffWakeManually: string;
  chooseOption: string;
  painHowBad: (loc: string) => string;
  holdingSelection: (elapsed: number, target: number) => string;
  closeEyesSelect: string;
  sendConfirmTitle: (summary: string) => string;
  closeEyesYes: string;
  noBlinkCancel: (sec: number) => string;
  sendingHelpIn: (sec: number) => string;
  closeEyesCancel: string;
  notDeliveredBadge: string;
  notDeliveredDesc: (consoleName: string) => string;
  replyPrefix: (who: string, reply: string) => string;
  waitingAck: (consoleName: string) => string;
  serverOfflineRetry: string;
  helpBtn: string;
  doubleBlinkMenu: string;
  statusLabels: Record<string, string>;
  menuHeaders: Record<string, string>;
}

const UI_STRINGS: Record<AppLang, PatientUiStrings> = {
  en: {
    modeLabel: 'Mode',
    hospitalMode: 'Hospital',
    homeMode: 'Home',
    cameraSimulated: 'Camera: SIMULATED',
    cameraFaceLost: 'Camera: Face lost (>3s)',
    cameraOk: 'Camera: OK',
    cameraOff: 'Camera: Off',
    serverConnected: 'Server: Connected',
    serverOffline: 'Server: Offline',
    requestLabel: 'Request',
    requestNone: 'None',
    watchOn: 'Watch Mode: On',
    watchOff: 'Watch Mode: Off',
    holdBlinkSim: 'Hold Blink (SIMULATED)',
    howItWorks: 'How It Works',
    setup: 'Setup',
    nurseConsole: 'Nurse Console',
    familyConsole: 'Family Console',
    picturesVoice: 'Pictures + Voice',
    largeCard: 'Large Single Card',
    audioFirst: 'Audio-First',
    motionOn: 'Motion: On',
    motionOff: 'Motion: Off',
    hideCamera: 'Hide Camera',
    showCamera: 'Show Camera',
    roomOn: 'Room: On',
    roomOff: 'Room: Off',
    restingTitle: 'Blink 2 times to start',
    restingSub: 'Close your eyes until the soft beep, open, and repeat once.',
    staffWakeManually: 'Staff: Wake Manually',
    chooseOption: 'Choose an option',
    painHowBad: (loc) => `Pain (${loc}) — How bad?`,
    holdingSelection: (elapsed, target) => `Eyes closed — holding selection (${elapsed} ms / ${target} ms)`,
    closeEyesSelect: 'Close eyes until the beep to select',
    sendConfirmTitle: (summary) => `Send ${summary}?`,
    closeEyesYes: 'Close eyes until beep = YES',
    noBlinkCancel: (sec) => `No blink within ${sec} s = Cancel`,
    sendingHelpIn: (sec) => `Sending HELP in ${sec} s`,
    closeEyesCancel: 'Close eyes until beep to CANCEL',
    notDeliveredBadge: 'NOT DELIVERED',
    notDeliveredDesc: (consoleName) => `Not delivered to ${consoleName} console — retrying automatically with same ID.`,
    replyPrefix: (who, reply) => `${who} reply: ${reply}`,
    waitingAck: (consoleName) => `Waiting for ${consoleName} acknowledgement…`,
    serverOfflineRetry: 'Server offline — retrying automatically.',
    helpBtn: 'HELP',
    doubleBlinkMenu: 'Double blink to open menu / call Help',
    statusLabels: {
      QUEUED: 'QUEUED',
      SENT: 'SENT',
      RECEIVED: 'RECEIVED',
      COMING: 'COMING',
      DONE: 'DONE',
      NOT_DELIVERED: 'NOT DELIVERED'
    },
    menuHeaders: {
      yes_no: 'YES / NO',
      needs: 'NEEDS',
      pain_location: 'PAIN LOCATION',
      home: 'HOME CONTROL',
      fan_speed: 'FAN SPEED',
      hospital_comfort: 'WARD CARE',
      watch_root: 'YES / NO & NEEDS'
    }
  },
  hi: {
    modeLabel: 'मोड',
    hospitalMode: 'अस्पताल',
    homeMode: 'घर',
    cameraSimulated: 'कैमरा: सिमुलेटेड',
    cameraFaceLost: 'कैमरा: चेहरा नहीं दिख रहा (>3s)',
    cameraOk: 'कैमरा: ठीक है',
    cameraOff: 'कैमरा: बंद',
    serverConnected: 'सर्वर: जुड़ा है',
    serverOffline: 'सर्वर: ऑफ़लाइन',
    requestLabel: 'अनुरोध',
    requestNone: 'कोई नहीं',
    watchOn: 'वॉच मोड: चालू',
    watchOff: 'वॉच मोड: बंद',
    holdBlinkSim: 'पलक दबाएँ (सिमुलेटेड)',
    howItWorks: 'कैसे काम करता है',
    setup: 'सेटअप',
    nurseConsole: 'नर्स कंसोल',
    familyConsole: 'परिवार कंसोल',
    picturesVoice: 'चित्र + आवाज़',
    largeCard: 'बड़ा सिंगल कार्ड',
    audioFirst: 'ऑडियो-फ़र्स्ट',
    motionOn: 'मोशन: चालू',
    motionOff: 'मोशन: बंद',
    hideCamera: 'कैमरा छुपाएँ',
    showCamera: 'कैमरा दिखाएँ',
    roomOn: 'कमरा: चालू',
    roomOff: 'कमरा: बंद',
    restingTitle: 'शुरू करने के लिए 2 बार पलक झपकाएँ',
    restingSub: 'बीप की आवाज़ तक आँखें बंद रखें, खोलें, और एक बार दोहराएँ।',
    staffWakeManually: 'स्टाफ़: मैन्युअल रूप से जगाएँ',
    chooseOption: 'एक विकल्प चुनें',
    painHowBad: (loc) => `दर्द (${loc}) — कितना तेज़ है?`,
    holdingSelection: (elapsed, target) => `आँखें बंद — चयन रोका गया (${elapsed} ms / ${target} ms)`,
    closeEyesSelect: 'चुनने के लिए बीप तक आँखें बंद रखें',
    sendConfirmTitle: (summary) => `क्या "${summary}" भेजें?`,
    closeEyesYes: 'बीप तक आँखें बंद = हाँ',
    noBlinkCancel: (sec) => `${sec} सेकंड में पलक न झपकाने पर रद्द होगा`,
    sendingHelpIn: (sec) => `${sec} सेकंड में मदद भेजी जा रही है`,
    closeEyesCancel: 'रद्द करने के लिए बीप तक आँखें बंद रखें',
    notDeliveredBadge: 'संदेश नहीं पहुँचा',
    notDeliveredDesc: (consoleName) => `${consoleName} कंसोल तक नहीं पहुँचा — अपने आप फिर से प्रयास हो रहा है।`,
    replyPrefix: (who, reply) => `${who} का उत्तर: ${reply}`,
    waitingAck: (consoleName) => `${consoleName} की पुष्टि की प्रतीक्षा…`,
    serverOfflineRetry: 'सर्वर ऑफ़लाइन है — फिर से प्रयास हो रहा है।',
    helpBtn: 'मदद',
    doubleBlinkMenu: 'मेनू खोलने / मदद के लिए 2 बार पलक झपकाएँ',
    statusLabels: {
      QUEUED: 'कतार में',
      SENT: 'भेजा गया',
      RECEIVED: 'प्राप्त हुआ',
      COMING: 'आ रहे हैं',
      DONE: 'पूरा हुआ',
      NOT_DELIVERED: 'संदेश नहीं पहुँचा'
    },
    menuHeaders: {
      yes_no: 'हाँ / नहीं',
      needs: 'ज़रूरतें',
      pain_location: 'दर्द की जगह',
      home: 'होम कंट्रोल',
      fan_speed: 'पंखे की गति',
      hospital_comfort: 'वार्ड देखभाल',
      watch_root: 'हाँ / नहीं और ज़रूरतें'
    }
  },
  mr: {
    modeLabel: 'मोड',
    hospitalMode: 'हॉस्पिटल',
    homeMode: 'घर',
    cameraSimulated: 'कॅमेरा: सिम्युलेटेड',
    cameraFaceLost: 'कॅमेरा: चेहरा दिसत नाही (>3s)',
    cameraOk: 'कॅमेरा: ठीक आहे',
    cameraOff: 'कॅमेरा: बंद',
    serverConnected: 'सर्व्हर: जोडलेले',
    serverOffline: 'सर्व्हर: ऑफलाइन',
    requestLabel: 'विनंती',
    requestNone: 'काही नाही',
    watchOn: 'वॉच मोड: चालू',
    watchOff: 'वॉच मोड: बंद',
    holdBlinkSim: 'डोळे बंद ठेवा (सिम्युलेटेड)',
    howItWorks: 'कसे काम करते',
    setup: 'सेटअप',
    nurseConsole: 'नर्स कंसोल',
    familyConsole: 'कुटुंब कंसोल',
    picturesVoice: 'चित्रे + आवाज',
    largeCard: 'मोठे सिंगल कार्ड',
    audioFirst: 'ऑडिओ-फर्स्ट',
    motionOn: 'मोशन: चालू',
    motionOff: 'मोशन: बंद',
    hideCamera: 'कॅमेरा लपवा',
    showCamera: 'कॅमेरा दाखवा',
    roomOn: 'खोली: चालू',
    roomOff: 'खोली: बंद',
    restingTitle: 'सुरू करण्यासाठी २ वेळा डोळे मिचकावा',
    restingSub: 'बीपचा आवाज येईपर्यंत डोळे बंद ठेवा, उघडा आणि पुन्हा एकदा करा.',
    staffWakeManually: 'स्टाफ: मॅन्युअली सुरू करा',
    chooseOption: 'पर्याय निवडा',
    painHowBad: (loc) => `वेदना (${loc}) — किती तीव्र आहे?`,
    holdingSelection: (elapsed, target) => `डोळे बंद — निवड थांबवली आहे (${elapsed} ms / ${target} ms)`,
    closeEyesSelect: 'निवडण्यासाठी बीप येईपर्यंत डोळे बंद ठेवा',
    sendConfirmTitle: (summary) => `"${summary}" पाठवायचे का?`,
    closeEyesYes: 'बीपपर्यंत डोळे बंद = हो',
    noBlinkCancel: (sec) => `${sec} सेकंदात डोळे न मिटल्यास रद्द होईल`,
    sendingHelpIn: (sec) => `${sec} सेकंदात मदत पाठवली जात आहे`,
    closeEyesCancel: 'रद्द करण्यासाठी बीपपर्यंत डोळे बंद ठेवा',
    notDeliveredBadge: 'संदेश पोहोचला नाही',
    notDeliveredDesc: (consoleName) => `${consoleName} कंसोलपर्यंत पोहोचला नाही — पुन्हा प्रयत्न सुरू आहे.`,
    replyPrefix: (who, reply) => `${who} यांचा प्रतिसाद: ${reply}`,
    waitingAck: (consoleName) => `${consoleName} यांच्या पावतीची प्रतीक्षा…`,
    serverOfflineRetry: 'सर्व्हर ऑफलाइन आहे — पुन्हा प्रयत्न सुरू आहे.',
    helpBtn: 'मदत',
    doubleBlinkMenu: 'मेनू उघडण्यासाठी / मदतीसाठी २ वेळा डोळे मिचकावा',
    statusLabels: {
      QUEUED: 'रांगेत',
      SENT: 'पाठवले',
      RECEIVED: 'मिळाले',
      COMING: 'येत आहेत',
      DONE: 'पूर्ण झाले',
      NOT_DELIVERED: 'संदेश पोहोचला नाही'
    },
    menuHeaders: {
      yes_no: 'हो / नाही',
      needs: 'गरजा',
      pain_location: 'वेदनेची जागा',
      home: 'होम कंट्रोल',
      fan_speed: 'पंख्याचा वेग',
      hospital_comfort: 'वॉर्ड काळजी',
      watch_root: 'हो / नाही आणि गरजा'
    }
  }
};

export function getUiStrings(lang: AppLang): PatientUiStrings {
  return UI_STRINGS[lang] ?? UI_STRINGS.en;
}

