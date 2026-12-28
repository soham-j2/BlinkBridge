import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bell,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  Fan,
  Inbox,
  Moon,
  Pause,
  Play,
  Send,
  UserCheck,
  Volume2,
  VolumeX
} from 'lucide-react';
import type { CareMode } from '@blinkbridge/shared';
import { speakText, stopSpeech } from '../interaction/speech';

export type GuideLang = 'en' | 'hi';
export type GuideProfile = 'standard' | 'pictures' | 'voice' | 'large_text' | 'single_card';

interface GuideStep {
  id: string;
  title: Record<GuideLang, string>;
  caption: Record<GuideLang, string>;
  miniLabel: Record<GuideLang, string>;
  icon: 'moon' | 'eye' | 'pulse' | 'bell' | 'send' | 'inbox' | 'responder' | 'check' | 'warn' | 'cam' | 'fan';
  blinks?: number;
  trackStage?: number; // 0=Sent, 1=Received, 2=Coming, 3=Done
  alarm?: boolean;
  cameraBlocked?: boolean;
  tiles?: Array<{ label: Record<GuideLang, string>; active?: boolean; confirm?: boolean }>;
}

function buildSteps(careMode: CareMode): GuideStep[] {
  const isHome = careMode === 'home';
  const responderEn = isHome ? 'Family' : 'Nurse';
  const responderHi = isHome ? 'परिवार' : 'नर्स';

  return [
    {
      id: 'resting',
      title: { en: '1. Resting Screen', hi: '1. आराम की स्क्रीन' },
      caption: {
        en: 'The screen stays dim and quiet while you rest. Natural blinks do nothing.',
        hi: 'आराम करते समय स्क्रीन शांत रहती है। सामान्य पलक झपकाने से कुछ नहीं होता।'
      },
      miniLabel: { en: 'Resting', hi: 'आराम' },
      icon: 'moon'
    },
    {
      id: 'wake',
      title: { en: '2. Wake with 2 Longer Blinks', hi: '2. दो लंबी पलक झपकाकर जगाएँ' },
      caption: {
        en: 'Close your eyes until the soft beep, open, and repeat once to start.',
        hi: 'बीप की आवाज़ आने तक आँखें बंद रखें, खोलें, और एक बार दोहराएँ।'
      },
      miniLabel: { en: 'Blink 2x', hi: '2 बार पलक' },
      icon: 'eye',
      blinks: 2
    },
    {
      id: 'scan',
      title: { en: '3. Choices Scan One by One', hi: '3. विकल्प एक-एक कर आते हैं' },
      caption: {
        en: 'Each card highlights and speaks aloud. Close your eyes longer on what you need.',
        hi: 'हर कार्ड एक-एक करके चमकता और बोलता है। अपनी ज़रूरत पर लंबी पलक झपकाएँ।'
      },
      miniLabel: { en: 'Pain', hi: 'दर्द' },
      icon: 'pulse',
      blinks: 1,
      tiles: [
        { label: { en: 'Help', hi: 'मदद' } },
        { label: { en: 'Yes / No', hi: 'हाँ / नहीं' } },
        { label: { en: 'Needs', hi: 'ज़रूरत' } },
        { label: { en: 'Pain', hi: 'दर्द' }, active: true }
      ]
    },
    {
      id: 'confirm',
      title: { en: '4. Confirm Before Sending', hi: '4. भेजने से पहले पुष्टि' },
      caption: {
        en: 'Close your eyes again to send, or wait 6 seconds to cancel automatically.',
        hi: 'भेजने के लिए फिर से आँखें बंद करें, या रद्द करने के लिए 6 सेकंड रुकें।'
      },
      miniLabel: { en: 'Confirm', hi: 'पुष्टि' },
      icon: 'pulse',
      blinks: 1,
      tiles: [
        { label: { en: 'Chest Pain — Very Bad', hi: 'छाती में तेज़ दर्द' }, confirm: true }
      ]
    },
    {
      id: 'sent',
      title: { en: '5. Sent & Delivered', hi: '5. संदेश भेजा गया' },
      caption: {
        en: `Your request travels immediately to the ${responderEn} console.`,
        hi: `आपका संदेश तुरंत ${responderHi} कंसोल पर पहुँचता है।`
      },
      miniLabel: { en: 'Sent', hi: 'भेजा' },
      icon: 'send',
      trackStage: 0
    },
    {
      id: 'received',
      title: { en: `6. ${responderEn} Received`, hi: `6. ${responderHi} को मिला` },
      caption: {
        en: `The ${responderEn} console acknowledges receipt automatically so you know it arrived.`,
        hi: `${responderHi} कंसोल अपने आप प्राप्ति की पुष्टि करता है।`
      },
      miniLabel: { en: 'Received', hi: 'मिला' },
      icon: 'inbox',
      trackStage: 1
    },
    {
      id: 'coming',
      title: { en: `7. ${responderEn} Is Coming`, hi: `7. ${responderHi} आ रहे हैं` },
      caption: {
        en: `One tap on the ${responderEn} console shows "${responderEn} is coming" on your screen.`,
        hi: `${responderHi} के एक टैप से आपकी स्क्रीन पर "${responderHi} आ रहे हैं" दिखता है।`
      },
      miniLabel: { en: `${responderEn} Coming`, hi: 'आ रहे हैं' },
      icon: 'responder',
      trackStage: 2
    },
    {
      id: 'done',
      title: { en: '8. Request Complete', hi: '8. अनुरोध पूरा हुआ' },
      caption: {
        en: 'When finished, the status updates to Done.',
        hi: 'मदद मिलने पर स्थिति "पूरा हुआ" हो जाती है।'
      },
      miniLabel: { en: 'Done', hi: 'पूरा' },
      icon: 'check',
      trackStage: 3
    },
    isHome
      ? {
          id: 'iot',
          title: { en: '9. Home Appliances & Fan Speed', hi: '9. घर के उपकरण और पंखे की गति' },
          caption: {
            en: 'In Home mode, blink to turn lights on/off or set fan speed (Off, Low, Medium, High).',
            hi: 'होम मोड में, पलक झपकाकर लाइट और पंखे की गति (कम, मध्यम, तेज़) नियंत्रित करें।'
          },
          miniLabel: { en: 'Fan High', hi: 'पंखा तेज़' },
          icon: 'fan',
          blinks: 1,
          tiles: [
            { label: { en: 'Fan Low', hi: 'कम' } },
            { label: { en: 'Fan Med', hi: 'मध्यम' } },
            { label: { en: 'Fan High', hi: 'तेज़' }, active: true },
            { label: { en: 'Light On', hi: 'लाइट चालू' } }
          ]
        }
      : {
          id: 'ward_care',
          title: { en: '9. Hospital Ward Care', hi: '9. अस्पताल वार्ड देखभाल' },
          caption: {
            en: 'In Hospital mode, blink Ward Care to request bed adjustment, a blanket, dim lights, or a doctor.',
            hi: 'अस्पताल मोड में, बेड ठीक करने, कंबल, लाइट या डॉक्टर को बुलाने के लिए पलक झपकाएँ।'
          },
          miniLabel: { en: 'Ward Care', hi: 'वार्ड देखभाल' },
          icon: 'pulse',
          blinks: 1,
          tiles: [
            { label: { en: 'Adjust Bed', hi: 'बेड' }, active: true },
            { label: { en: 'Blanket', hi: 'कंबल' } },
            { label: { en: 'Doctor', hi: 'डॉक्टर' } },
            { label: { en: 'Back', hi: 'वापस' } }
          ]
        },
    {
      id: 'safety',
      title: { en: '10. Safety: Not Delivered & Camera Check', hi: '10. सुरक्षा और कैमरा चेतावनी' },
      caption: {
        en: 'If the network drops or your eyes are not seen, both you and your caregiver are warned.',
        hi: 'नेटवर्क बंद होने या आँखें न दिखने पर तुरंत चेतावनी दी जाती है।'
      },
      miniLabel: { en: 'Alert', hi: 'चेतावनी' },
      icon: 'cam',
      alarm: true,
      cameraBlocked: true
    },
    {
      id: 'rest_gesture',
      title: { en: '11. Rest Anytime (3 Fast Blinks)', hi: '11. कभी भी आराम (3 तेज़ पलक)' },
      caption: {
        en: 'Whenever you feel tired, blink 3 times fast (or select Rest) to return to the dim screen.',
        hi: 'थकान होने पर 3 बार तेज़ पलक झपकाएँ और स्क्रीन आराम मोड में चली जाएगी।'
      },
      miniLabel: { en: '3x Blink → Rest', hi: '3 पलक → आराम' },
      icon: 'moon',
      blinks: 3
    }
  ];
}

interface AnimatedGuideViewProps {
  careMode: CareMode;
  onStartUsing: () => void;
  onBackToSetup: () => void;
}

export const AnimatedGuideView: React.FC<AnimatedGuideViewProps> = ({
  careMode,
  onStartUsing,
  onBackToSetup
}) => {
  const [lang, setLang] = useState<GuideLang>('en');
  const [profile, setProfile] = useState<GuideProfile>('standard');
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [eyesShut, setEyesShut] = useState(false);
  const [blinkCue, setBlinkCue] = useState('');

  const steps = React.useMemo(() => buildSteps(careMode), [careMode]);
  const step = steps[stepIdx] ?? steps[0];
  const isHome = careMode === 'home';
  const responderLabel = isHome ? (lang === 'hi' ? 'परिवार' : 'Family') : (lang === 'hi' ? 'नर्स' : 'Nurse');
  const runIdRef = useRef(0);

  // Run per-step animation & narration
  useEffect(() => {
    const runId = ++runIdRef.current;
    setEyesShut(false);
    setBlinkCue('');

    const title = step.title[lang];
    const caption = step.caption[lang];
    speakText(`${title}. ${caption}`, { muted });

    let cancelled = false;
    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    const runSequence = async () => {
      if (step.blinks && step.blinks > 0) {
        for (let b = 1; b <= step.blinks; b++) {
          await wait(900);
          if (cancelled || runId !== runIdRef.current) return;
          setEyesShut(true);
          setBlinkCue(
            step.blinks === 3
              ? lang === 'hi'
                ? `तेज़ पलक ${b}/3`
                : `Quick blink ${b}/3`
              : lang === 'hi'
                ? `लंबी पलक ${b}/${step.blinks}`
                : `Long blink ${b}/${step.blinks}`
          );
          await wait(step.blinks === 3 ? 450 : 1200);
          if (cancelled || runId !== runIdRef.current) return;
          setEyesShut(false);
          await wait(350);
        }
        setBlinkCue('');
      } else {
        await wait(3800);
      }

      await wait(2400);
      if (!cancelled && runId === runIdRef.current && playing) {
        setStepIdx((prev) => (prev + 1) % steps.length);
      }
    };

    void runSequence();

    return () => {
      cancelled = true;
      stopSpeech();
    };
  }, [stepIdx, lang, playing, muted, step, steps.length]);

  const nurseOffset =
    step.trackStage === 2 ? -42 : step.trackStage === 3 ? -72 : 0;

  const renderMiniIcon = () => {
    const props = { size: 28, color: '#0b63b6' };
    switch (step.icon) {
      case 'moon':
        return <Moon {...props} />;
      case 'eye':
        return <Eye {...props} />;
      case 'pulse':
        return <Activity {...props} />;
      case 'bell':
        return <Bell {...props} />;
      case 'send':
        return <Send {...props} />;
      case 'inbox':
        return <Inbox {...props} />;
      case 'responder':
        return <UserCheck {...props} />;
      case 'check':
        return <CheckCircle2 {...props} color="#147d64" />;
      case 'warn':
        return <AlertTriangle {...props} color="#b4232f" />;
      case 'cam':
        return <CameraOff {...props} color="#b4232f" />;
      case 'fan':
        return <Fan {...props} className="fan-spin" />;
    }
  };

  return (
    <div className={`guide-shell profile-${profile}`}>
      <header className="guide-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Eye size={28} color="#1d5fa7" />
          <div>
            <h1 style={{ margin: 0, fontSize: 20 }}>
              {lang === 'hi' ? 'BlinkBridge कैसे काम करता है' : 'How BlinkBridge Works'}
            </h1>
            <div style={{ fontSize: 13, color: 'var(--setup-muted)' }}>
              {isHome ? 'Home Mode (Family)' : 'Hospital Mode (Nurse)'} · Animated Guide
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <select
            aria-label="Guide profile"
            className="guide-select"
            value={profile}
            onChange={(e) => setProfile(e.target.value as GuideProfile)}
          >
            <option value="standard">Standard View</option>
            <option value="pictures">Pictures + Voice</option>
            <option value="large_text">Large Text</option>
            <option value="single_card">Low Vision (Single Card)</option>
          </select>

          <button
            className="btn btn-secondary"
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => setLang((l) => (l === 'en' ? 'hi' : 'en'))}
          >
            {lang === 'en' ? 'हिन्दी' : 'English'}
          </button>

          <button
            className="btn btn-secondary"
            style={{ padding: '6px 12px', fontSize: 13 }}
            onClick={() => setMuted((m) => !m)}
            aria-label={muted ? 'Unmute guide' : 'Mute guide'}
          >
            {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>

          <button className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: 13 }} onClick={onBackToSetup}>
            Setup
          </button>

          <button className="btn btn-primary" style={{ padding: '8px 16px', fontSize: 14, background: '#1d5fa7' }} onClick={onStartUsing}>
            {lang === 'hi' ? 'अभी शुरू करें' : 'Start Using BlinkBridge'}
          </button>
        </div>
      </header>

      <main className={`guide-monitor ${step.alarm ? 'alarm' : ''}`}>
        {/* Animated Clinical SVG Scene */}
        <div className="guide-svg-wrap">
          <svg viewBox="0 0 360 250" className={`guide-svg ${eyesShut ? 'shut' : ''} ${step.cameraBlocked ? 'blocked' : ''}`} role="img" aria-label="Animated BlinkBridge patient and responder diagram">
            <rect width="360" height="250" rx="14" fill="#e9f2fa" />
            <rect y="205" width="360" height="45" fill="#cddbe8" />
            <rect x="306" y="62" width="46" height="143" fill="#c3d6e8" />
            {/* Bed / Chair */}
            <path d="M14 112V222M14 190H238V222" stroke="#526b82" strokeWidth="8" fill="none" />
            <rect x="20" y="170" width="220" height="24" rx="8" fill="#fff" />
            <rect x="24" y="138" width="54" height="34" rx="14" fill="#fff" stroke="#b8c9d9" />
            <path d="M60 178Q70 142 102 150L150 168Q210 152 236 174V188H60Z" fill="#6fa8dc" />
            {/* Patient Head */}
            <circle cx="66" cy="132" r="25" fill="#d9a37c" />
            <path d="M41 130Q42 101 70 107Q92 110 91 130Q75 114 41 130Z" fill="#33261f" />
            {/* Small Eyes */}
            <g transform="translate(58 131) scale(0.38)" fill="none" stroke="#102a43" strokeWidth="3" strokeLinecap="round">
              <g className="eye-open"><path d="M-14 0Q0-13 14 0Q0 13-14 0Z" fill="#fff" /><circle r="5" fill="#0b63b6" /></g>
              <path className="eye-shut" d="M-14 0Q0 8 14 0" />
            </g>
            <g transform="translate(76 131) scale(0.38)" fill="none" stroke="#102a43" strokeWidth="3" strokeLinecap="round">
              <g className="eye-open"><path d="M-14 0Q0-13 14 0Q0 13-14 0Z" fill="#fff" /><circle r="5" fill="#0b63b6" /></g>
              <path className="eye-shut" d="M-14 0Q0 8 14 0" />
            </g>
            <path d="M60 145Q67 149 74 145" stroke="#7a4a35" strokeWidth="2" fill="none" />

            {/* Camera Beam */}
            {!step.cameraBlocked && (
              <path d="M184 46L58 124L76 142Z" fill="#0b63b6" opacity="0.16" />
            )}

            {/* Bedside Screen */}
            <path d="M240 205V95H232" stroke="#526b82" strokeWidth="5" fill="none" />
            <rect x="138" y="52" width="94" height="72" rx="8" fill="#fff" stroke="#102a43" strokeWidth="5" />
            <rect x="175" y="40" width="20" height="12" rx="3" fill="#102a43" />
            <circle cx="185" cy="46" r="3.5" fill="#4fd1ff" />

            {/* Alarm Rings or Camera Blocked X */}
            {step.alarm && (
              <path d="M242 70q10 14 0 28M251 62q18 22 0 44" stroke="#b4232f" strokeWidth="4" fill="none" />
            )}
            {step.cameraBlocked && (
              <path d="M108 74l24 24M132 74l-24 24" stroke="#b4232f" strokeWidth="6" />
            )}

            {/* Magnified Eyes Bubble */}
            <circle cx="112" cy="38" r="34" fill="#fff" stroke="#0b63b6" strokeWidth="3" />
            <path d="M92 66L74 108" stroke="#0b63b6" strokeWidth="2" />
            <g transform="translate(97 38) scale(0.95)" fill="none" stroke="#102a43" strokeWidth="3" strokeLinecap="round">
              <g className="eye-open"><path d="M-14 0Q0-13 14 0Q0 13-14 0Z" fill="#fff" /><circle r="5" fill="#0b63b6" /></g>
              <path className="eye-shut" d="M-14 0Q0 8 14 0" />
            </g>
            <g transform="translate(127 38) scale(0.95)" fill="none" stroke="#102a43" strokeWidth="3" strokeLinecap="round">
              <g className="eye-open"><path d="M-14 0Q0-13 14 0Q0 13-14 0Z" fill="#fff" /><circle r="5" fill="#0b63b6" /></g>
              <path className="eye-shut" d="M-14 0Q0 8 14 0" />
            </g>

            {/* Request Signal Dot */}
            {step.trackStage === 0 && (
              <circle cx="232" cy="80" r="7" fill="#147d64" className="guide-dot-send" />
            )}
            {step.trackStage !== undefined && step.trackStage > 0 && (
              <circle cx="328" cy="98" r="7" fill="#147d64" />
            )}

            {/* Responder (Nurse or Family) */}
            <g style={{ transform: `translateX(${nurseOffset}px)`, transition: 'transform 1.4s ease-in-out' }}>
              <circle cx="329" cy="108" r="15" fill="#c68a64" />
              {!isHome && (
                <path d="M316 100Q329 82 342 100Z" fill="#fff" stroke="#0b63b6" strokeWidth="2" />
              )}
              <path d="M310 170Q312 126 329 126T348 170Z" fill={isHome ? '#1d5fa7' : '#147d64'} />
              <path d="M320 170V214M338 170V214" stroke="#102a43" strokeWidth="8" />
            </g>

            <text x="185" y="20" textAnchor="middle" fontSize="11" fontWeight="700" fill="#102a43">Camera</text>
            <text x="185" y="138" textAnchor="middle" fontSize="11" fontWeight="700" fill="#102a43">Screen</text>
            <text x="70" y="240" textAnchor="middle" fontSize="11" fontWeight="700" fill="#102a43">
              {lang === 'hi' ? 'आप' : 'You'}
            </text>
            <text x="328" y="240" textAnchor="middle" fontSize="11" fontWeight="700" fill="#102a43">
              {responderLabel}
            </text>
          </svg>

          {/* Live Mini Screen Overlay inside the monitor */}
          <div className="guide-mini-overlay">
            {renderMiniIcon()}
            <span>{step.miniLabel[lang]}</span>
          </div>
        </div>

        {/* Blink Cue */}
        <div className="guide-cue">{blinkCue}</div>

        {/* Step Title & Tiles / Card */}
        <h2 style={{ margin: '4px 0', fontSize: profile === 'large_text' ? 28 : 22 }}>{step.title[lang]}</h2>

        {step.tiles ? (
          <div className="guide-tiles">
            {step.tiles.map((t, idx) => (
              <div
                key={idx}
                className={`guide-tile ${t.active ? 'active' : ''} ${t.confirm ? 'confirm' : ''}`}
              >
                {t.label[lang]}
              </div>
            ))}
          </div>
        ) : (
          <div className="guide-focus-card">
            {renderMiniIcon()}
            <div style={{ fontSize: 22, fontWeight: 700 }}>{step.miniLabel[lang]}</div>
          </div>
        )}

        <p className="guide-caption">{step.caption[lang]}</p>

        {/* Delivery Tracker Strip */}
        <div className="guide-track">
          {[
            { label: lang === 'hi' ? 'भेजा' : 'Sent', icon: <Send size={18} /> },
            { label: lang === 'hi' ? 'मिला' : 'Received', icon: <Inbox size={18} /> },
            { label: lang === 'hi' ? 'आ रहे हैं' : 'Coming', icon: <UserCheck size={18} /> },
            { label: lang === 'hi' ? 'पूरा' : 'Done', icon: <CheckCircle2 size={18} /> }
          ].map((tr, idx) => (
            <div
              key={idx}
              className={`guide-track-step ${
                step.trackStage !== undefined && idx <= step.trackStage ? 'done' : ''
              }`}
            >
              {tr.icon}
              <span>{tr.label}</span>
            </div>
          ))}
        </div>
      </main>

      {/* Bottom Controls */}
      <footer className="guide-bar">
        <button className="btn btn-secondary" onClick={() => setStepIdx((s) => (s - 1 + steps.length) % steps.length)}>
          <ChevronLeft size={16} /> {lang === 'hi' ? 'पीछे' : 'Back'}
        </button>
        <button className="btn btn-secondary" onClick={() => setPlaying((p) => !p)}>
          {playing ? <Pause size={16} /> : <Play size={16} />}
          {playing ? (lang === 'hi' ? 'रोकें' : 'Pause') : (lang === 'hi' ? 'चलाएँ' : 'Play')}
        </button>
        <button className="btn btn-secondary" onClick={() => setStepIdx((s) => (s + 1) % steps.length)}>
          {lang === 'hi' ? 'आगे' : 'Next'} <ChevronRight size={16} />
        </button>
        <span style={{ fontSize: 13, color: 'var(--setup-muted)', fontWeight: 700 }}>
          {stepIdx + 1} / {steps.length}
        </span>
      </footer>
    </div>
  );
};

