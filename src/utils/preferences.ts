import { getStoredThemePreference } from './theme';
import { FamilyPerson } from '../types/family';

export type WeekStartDay = 'sunday' | 'monday';
export type TimeFormatPreference = '12h' | '24h';

export const CURRENCIES = {
  PHP: 'Philippine peso', USD: 'US dollar', JPY: 'Japanese yen', EUR: 'Euro',
  GBP: 'British pound', SGD: 'Singapore dollar', AUD: 'Australian dollar',
  CAD: 'Canadian dollar', CNY: 'Chinese yuan', HKD: 'Hong Kong dollar',
  INR: 'Indian rupee', IDR: 'Indonesian rupiah', KRW: 'South Korean won',
  MYR: 'Malaysian ringgit', NZD: 'New Zealand dollar', THB: 'Thai baht',
  VND: 'Vietnamese dong', AED: 'UAE dirham', SAR: 'Saudi riyal',
} as const;
export type Currency = keyof typeof CURRENCIES;

export interface UserPreferences {
  currency: Currency;
  theme: 'system' | 'light' | 'dark';
  householdName: string;
  weekStartsOn: WeekStartDay;
  timeFormat: TimeFormatPreference;
  defaultReminderMinutes: number;
  billReminderDaysBefore: number;
  notifyEventAlerts: boolean;
  notifyBillDueAlerts: boolean;
  notifyMedicalFollowUps: boolean;
  autoEncryptMedicalRecords: boolean;
  autoSyncGoogleCalendar: boolean;
}

export const PREFERENCES_STORAGE_KEY = 'convocalendar-preferences';
export const MEMBERS_STORAGE_KEY = 'convocalendar-members';

export const MEMBER_COLOR_PALETTE: { label: string; hex: string }[] = [
  { label: 'Teal', hex: '#0f766e' },
  { label: 'Cobalt', hex: '#1d4ed8' },
  { label: 'Amber', hex: '#b45309' },
  { label: 'Violet', hex: '#7c3aed' },
  { label: 'Rose', hex: '#be123c' },
  { label: 'Emerald', hex: '#047857' },
  { label: 'Cyan', hex: '#0e7490' },
  { label: 'Slate', hex: '#475569' },
];

export const DEFAULT_PREFERENCES: UserPreferences = {
  currency: 'PHP',
  theme: 'system',
  householdName: 'My household',
  weekStartsOn: 'sunday',
  timeFormat: '24h',
  defaultReminderMinutes: 60,
  billReminderDaysBefore: 5,
  notifyEventAlerts: true,
  notifyBillDueAlerts: true,
  notifyMedicalFollowUps: true,
  autoEncryptMedicalRecords: true,
  autoSyncGoogleCalendar: false,
};

export function sanitizePreferences(raw: Partial<UserPreferences> | null | undefined): UserPreferences {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_PREFERENCES };
  const householdName =
    typeof raw.householdName === 'string' && raw.householdName.trim()
      ? raw.householdName.trim().slice(0, 60)
      : DEFAULT_PREFERENCES.householdName;
  const weekStartsOn: WeekStartDay = raw.weekStartsOn === 'monday' ? 'monday' : 'sunday';
  const timeFormat: TimeFormatPreference = raw.timeFormat === '12h' ? '12h' : '24h';
  const allowedReminders = [15, 60, 120, 1440];
  const defaultReminderMinutes = allowedReminders.includes(Number(raw.defaultReminderMinutes))
    ? Number(raw.defaultReminderMinutes)
    : DEFAULT_PREFERENCES.defaultReminderMinutes;
  const allowedBillLead = [3, 5, 7, 14];
  const billReminderDaysBefore = allowedBillLead.includes(Number(raw.billReminderDaysBefore))
    ? Number(raw.billReminderDaysBefore)
    : DEFAULT_PREFERENCES.billReminderDaysBefore;

  return {
    householdName,
    currency: raw.currency && Object.hasOwn(CURRENCIES, raw.currency)
      ? raw.currency : DEFAULT_PREFERENCES.currency,
    theme: raw.theme === 'dark' || raw.theme === 'light' ? raw.theme : 'system',
    weekStartsOn,
    timeFormat,
    defaultReminderMinutes,
    billReminderDaysBefore,
    notifyEventAlerts:
      typeof raw.notifyEventAlerts === 'boolean'
        ? raw.notifyEventAlerts
        : DEFAULT_PREFERENCES.notifyEventAlerts,
    notifyBillDueAlerts:
      typeof raw.notifyBillDueAlerts === 'boolean'
        ? raw.notifyBillDueAlerts
        : DEFAULT_PREFERENCES.notifyBillDueAlerts,
    notifyMedicalFollowUps:
      typeof raw.notifyMedicalFollowUps === 'boolean'
        ? raw.notifyMedicalFollowUps
        : DEFAULT_PREFERENCES.notifyMedicalFollowUps,
    autoEncryptMedicalRecords:
      typeof raw.autoEncryptMedicalRecords === 'boolean'
        ? raw.autoEncryptMedicalRecords
        : DEFAULT_PREFERENCES.autoEncryptMedicalRecords,
    autoSyncGoogleCalendar:
      typeof raw.autoSyncGoogleCalendar === 'boolean'
        ? raw.autoSyncGoogleCalendar
        : DEFAULT_PREFERENCES.autoSyncGoogleCalendar,
  };
}

export function getStoredPreferences(): UserPreferences {
  if (typeof window === 'undefined') return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
    const theme = getStoredThemePreference();
    if (!raw) return { ...DEFAULT_PREFERENCES, theme };
    // Earlier versions displayed every bill in USD.
    return sanitizePreferences({ currency: 'USD', theme, ...JSON.parse(raw) });
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
}

export function getStoredMembers(fallback: FamilyPerson[]): FamilyPerson[] {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(MEMBERS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return fallback;
    const valid = parsed.filter(
      (item): item is FamilyPerson =>
        item &&
        typeof item.id === 'string' &&
        typeof item.name === 'string' &&
        item.name.trim().length > 0 &&
        typeof item.colorHex === 'string',
    );
    return valid.length > 0 ? valid : fallback;
  } catch {
    return fallback;
  }
}

export function saveMembers(members: FamilyPerson[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MEMBERS_STORAGE_KEY, JSON.stringify(members));
  } catch {
    // Ignore restricted storage errors
  }
}

export function formatTimeLabel(hhmm: string, format: TimeFormatPreference): string {
  const parts = hhmm.split(':');
  if (parts.length < 2) return hhmm;
  const hours = Number(parts[0]);
  const minutes = Number(parts[1]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return hhmm;
  if (format === '24h') {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
  }
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${String(minutes).padStart(2, '0')} ${period}`;
}
