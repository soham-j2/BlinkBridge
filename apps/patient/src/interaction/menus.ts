import type { CareMode, RequestPriority } from '@blinkbridge/shared';

export type MenuId =
  | 'root'
  | 'watch_root'
  | 'yes_no'
  | 'needs'
  | 'pain_location'
  | 'pain_severity'
  | 'home'
  | 'fan_speed'
  | 'hospital_comfort';

export type MenuItemKind = 'help' | 'submenu' | 'rest' | 'request' | 'iot_action' | 'back' | 'pain_location';

export interface MenuItem {
  id: string;
  label: string;
  spokenLabel: string;
  icon:
    | 'alert'
    | 'message'
    | 'heart'
    | 'activity'
    | 'home'
    | 'moon'
    | 'check'
    | 'x'
    | 'droplet'
    | 'bath'
    | 'move'
    | 'flame'
    | 'snowflake'
    | 'arrow_left'
    | 'phone'
    | 'fan'
    | 'lightbulb'
    | 'user';
  kind: MenuItemKind;
  nextMenu?: MenuId;
  category?: string;
  detail?: string;
  severity?: 'little' | 'medium' | 'very_bad';
}

export const MENUS: Record<MenuId, MenuItem[]> = {
  root: [
    { id: 'help', label: 'Help', spokenLabel: 'Help', icon: 'alert', kind: 'help', category: 'help', detail: 'urgent_help' },
    { id: 'yes_no', label: 'Yes / No', spokenLabel: 'Yes or No', icon: 'message', kind: 'submenu', nextMenu: 'yes_no' },
    { id: 'needs', label: 'Needs', spokenLabel: 'Needs', icon: 'heart', kind: 'submenu', nextMenu: 'needs' },
    { id: 'pain', label: 'Pain', spokenLabel: 'Pain', icon: 'activity', kind: 'submenu', nextMenu: 'pain_location' },
    { id: 'home', label: 'Home Control', spokenLabel: 'Home control', icon: 'home', kind: 'submenu', nextMenu: 'home' },
    { id: 'rest', label: 'Rest', spokenLabel: 'Rest', icon: 'moon', kind: 'rest' }
  ],
  watch_root: [
    { id: 'yes_no', label: 'Yes / No', spokenLabel: 'Yes or No', icon: 'message', kind: 'submenu', nextMenu: 'yes_no' },
    { id: 'needs', label: 'Needs', spokenLabel: 'Needs', icon: 'heart', kind: 'submenu', nextMenu: 'needs' }
  ],
  yes_no: [
    { id: 'yes', label: 'Yes', spokenLabel: 'Yes', icon: 'check', kind: 'request', category: 'yes_no', detail: 'yes' },
    { id: 'no', label: 'No', spokenLabel: 'No', icon: 'x', kind: 'request', category: 'yes_no', detail: 'no' },
    { id: 'back', label: 'Back', spokenLabel: 'Back', icon: 'arrow_left', kind: 'back', nextMenu: 'root' }
  ],
  needs: [
    { id: 'water', label: 'Water', spokenLabel: 'Water', icon: 'droplet', kind: 'request', category: 'needs', detail: 'water' },
    { id: 'toilet', label: 'Toilet', spokenLabel: 'Toilet', icon: 'bath', kind: 'request', category: 'needs', detail: 'toilet' },
    { id: 'change_position', label: 'Position', spokenLabel: 'Change position', icon: 'move', kind: 'request', category: 'needs', detail: 'change_position' },
    { id: 'too_hot', label: 'Too hot', spokenLabel: 'Too hot', icon: 'flame', kind: 'request', category: 'needs', detail: 'too_hot' },
    { id: 'too_cold', label: 'Too cold', spokenLabel: 'Too cold', icon: 'snowflake', kind: 'request', category: 'needs', detail: 'too_cold' },
    { id: 'back', label: 'Back', spokenLabel: 'Back', icon: 'arrow_left', kind: 'back', nextMenu: 'root' }
  ],
  pain_location: [
    { id: 'head', label: 'Head', spokenLabel: 'Head pain', icon: 'user', kind: 'pain_location', detail: 'head' },
    { id: 'chest', label: 'Chest', spokenLabel: 'Chest pain', icon: 'activity', kind: 'pain_location', detail: 'chest' },
    { id: 'stomach', label: 'Stomach', spokenLabel: 'Stomach pain', icon: 'activity', kind: 'pain_location', detail: 'stomach' },
    { id: 'back_pain', label: 'Back', spokenLabel: 'Back pain', icon: 'activity', kind: 'pain_location', detail: 'back' },
    { id: 'arm', label: 'Arm', spokenLabel: 'Arm pain', icon: 'activity', kind: 'pain_location', detail: 'arm' },
    { id: 'leg', label: 'Leg', spokenLabel: 'Leg pain', icon: 'activity', kind: 'pain_location', detail: 'leg' }
  ],
  pain_severity: [
    { id: 'little', label: 'Little', spokenLabel: 'A little pain', icon: 'activity', kind: 'request', category: 'pain', severity: 'little' },
    { id: 'medium', label: 'Medium', spokenLabel: 'Medium pain', icon: 'activity', kind: 'request', category: 'pain', severity: 'medium' },
    { id: 'very_bad', label: 'Very bad', spokenLabel: 'Very bad pain', icon: 'alert', kind: 'request', category: 'pain', severity: 'very_bad' },
    { id: 'back', label: 'Back', spokenLabel: 'Back', icon: 'arrow_left', kind: 'back', nextMenu: 'pain_location' }
  ],
  home: [
    { id: 'call_family', label: 'Call family', spokenLabel: 'Call family', icon: 'phone', kind: 'request', category: 'home', detail: 'call_family' },
    { id: 'fan_speed_menu', label: 'Fan speed', spokenLabel: 'Fan speed', icon: 'fan', kind: 'submenu', nextMenu: 'fan_speed' },
    { id: 'light_toggle', label: 'Light on/off', spokenLabel: 'Light on or off', icon: 'lightbulb', kind: 'iot_action', category: 'home', detail: 'light_toggle' },
    { id: 'auto_toggle', label: 'Auto rules', spokenLabel: 'Auto rules on or off', icon: 'activity', kind: 'iot_action', category: 'home', detail: 'auto_toggle' },
    { id: 'buzz_off', label: 'Silence buzzer', spokenLabel: 'Silence buzzer', icon: 'alert', kind: 'iot_action', category: 'home', detail: 'buzz_off' },
    { id: 'back', label: 'Back', spokenLabel: 'Back', icon: 'arrow_left', kind: 'back', nextMenu: 'root' }
  ],
  fan_speed: [
    { id: 'fan_0', label: 'Fan Off', spokenLabel: 'Fan off', icon: 'fan', kind: 'iot_action', category: 'home', detail: 'fan_speed:0' },
    { id: 'fan_1', label: 'Fan Low', spokenLabel: 'Fan low', icon: 'fan', kind: 'iot_action', category: 'home', detail: 'fan_speed:1' },
    { id: 'fan_2', label: 'Fan Medium', spokenLabel: 'Fan medium', icon: 'fan', kind: 'iot_action', category: 'home', detail: 'fan_speed:2' },
    { id: 'fan_3', label: 'Fan High', spokenLabel: 'Fan high', icon: 'fan', kind: 'iot_action', category: 'home', detail: 'fan_speed:3' },
    { id: 'back', label: 'Back', spokenLabel: 'Back', icon: 'arrow_left', kind: 'back', nextMenu: 'home' }
  ],
  hospital_comfort: [
    { id: 'adjust_bed', label: 'Adjust bed', spokenLabel: 'Adjust bed', icon: 'move', kind: 'request', category: 'ward', detail: 'adjust_bed' },
    { id: 'extra_blanket', label: 'Blanket', spokenLabel: 'Extra blanket', icon: 'heart', kind: 'request', category: 'ward', detail: 'extra_blanket' },
    { id: 'dim_lights', label: 'Dim lights', spokenLabel: 'Dim lights', icon: 'lightbulb', kind: 'request', category: 'ward', detail: 'dim_lights' },
    { id: 'call_doctor', label: 'Call doctor', spokenLabel: 'Call doctor', icon: 'phone', kind: 'request', category: 'ward', detail: 'call_doctor' },
    { id: 'back', label: 'Back', spokenLabel: 'Back', icon: 'arrow_left', kind: 'back', nextMenu: 'root' }
  ]
};

const HOSPITAL_WARD_TILE: MenuItem = {
  id: 'ward_care',
  label: 'Ward Care',
  spokenLabel: 'Ward care',
  icon: 'heart',
  kind: 'submenu',
  nextMenu: 'hospital_comfort'
};

export function getMenuItems(menuId: MenuId, careMode: CareMode): MenuItem[] {
  const items = MENUS[menuId] ?? MENUS.root;
  if (menuId === 'root' && careMode === 'hospital') {
    return items.map((item) => (item.id === 'home' ? HOSPITAL_WARD_TILE : item));
  }
  return items;
}

/**
 * Assigns priority according to PRD Section 6:
 * - Priority 1: Help, very bad pain, chest pain
 * - Priority 2: Other pain, toilet, change position, call doctor
 * - Priority 3: Water, temperature, yes/no, home, ward comfort
 */
export function computePriority(
  category: string,
  detail: string,
  severity?: 'little' | 'medium' | 'very_bad'
): RequestPriority {
  if (category === 'help') return 1;
  if (category === 'pain' && (severity === 'very_bad' || detail === 'chest')) return 1;
  if (category === 'pain') return 2;
  if (category === 'needs' && (detail === 'toilet' || detail === 'change_position')) return 2;
  if (category === 'ward' && detail === 'call_doctor') return 2;
  return 3;
}

