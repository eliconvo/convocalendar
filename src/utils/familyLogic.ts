import type { Currency } from './preferences';
import {
  BLUEPRINT_LIMITS,
  FamilyBill,
  FamilyEvent,
  FamilyPerson,
  MedicalRecord,
  UnifiedReminder,
} from '../types/family';

export interface BillComparisonResult {
  deltaCents: number;
  percentChange: number;
  direction: 'up' | 'down' | 'flat';
  formattedDelta: string;
}

export interface MonthlyBillsSummary {
  currentTotalCents: number;
  previousTotalCents: number;
  pendingCents: number;
  paidCount: number;
  overdueCount: number;
  overallDeltaPercent: number;
}

export interface CalendarDayCell {
  dateKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

export function formatCurrencyCents(cents: number, currency: Currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency,
    // Keep any pre-existing fractional amount visible even for whole-unit currencies.
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

export function computeBillComparison(
  amountCents: number,
  previousAmountCents: number,
  currency: Currency = 'USD',
): BillComparisonResult {
  const deltaCents = amountCents - previousAmountCents;
  if (previousAmountCents <= 0) {
    return {
      deltaCents,
      percentChange: amountCents > 0 ? 100 : 0,
      direction: amountCents > 0 ? 'up' : 'flat',
      formattedDelta: amountCents > 0 ? `+${formatCurrencyCents(amountCents, currency)}` : formatCurrencyCents(0, currency),
    };
  }
  const rawPct = (deltaCents / previousAmountCents) * 100;
  const percentChange = Math.round(rawPct * 10) / 10;
  const direction: 'up' | 'down' | 'flat' =
    deltaCents > 0 ? 'up' : deltaCents < 0 ? 'down' : 'flat';
  const sign = deltaCents > 0 ? '+' : deltaCents < 0 ? '-' : '';
  const absFormatted = formatCurrencyCents(Math.abs(deltaCents), currency);
  return {
    deltaCents,
    percentChange,
    direction,
    formattedDelta: `${sign}${absFormatted} (${sign}${Math.abs(percentChange).toFixed(1)}%)`,
  };
}

export function summarizeMonthlyBills(bills: FamilyBill[]): MonthlyBillsSummary {
  let currentTotalCents = 0;
  let previousTotalCents = 0;
  let pendingCents = 0;
  let paidCount = 0;
  let overdueCount = 0;

  for (const bill of bills) {
    currentTotalCents += bill.amountCents;
    previousTotalCents += bill.previousAmountCents;
    if (bill.status === 'paid') {
      paidCount += 1;
    } else {
      pendingCents += bill.amountCents;
    }
    if (bill.status === 'overdue') {
      overdueCount += 1;
    }
  }

  const overallDeltaPercent =
    previousTotalCents > 0
      ? Math.round(((currentTotalCents - previousTotalCents) / previousTotalCents) * 1000) / 10
      : 0;

  return {
    currentTotalCents,
    previousTotalCents,
    pendingCents,
    paidCount,
    overdueCount,
    overallDeltaPercent,
  };
}

export function getTodayDateKey(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getEventDateSpanKeys(startIso: string, endIso: string): string[] {
  const startDay = startIso.slice(0, 10);
  const endDay = endIso.slice(0, 10);
  if (!startDay || startDay.length < 10) return [];
  if (!endDay || endDay.length < 10 || endDay <= startDay) return [startDay];

  const startMs = Date.parse(`${startDay}T00:00:00Z`);
  const endMs = Date.parse(`${endDay}T00:00:00Z`);
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return [startDay];
  }

  const keys: string[] = [];
  const maxDays = 60;
  const dayMs = 86_400_000;
  for (let ms = startMs, count = 0; ms <= endMs && count < maxDays; ms += dayMs, count++) {
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    keys.push(`${y}-${m}-${d}`);
  }
  return keys.length > 0 ? keys : [startDay];
}

export function addDateCadence(
  dateKey: string,
  cadence: 'weekly' | 'monthly' | 'quarterly' | 'annual',
  steps: number = 1,
): string {
  const [yStr, mStr, dStr] = dateKey.slice(0, 10).split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
    return dateKey;
  }

  if (cadence === 'weekly') {
    const dt = new Date(Date.UTC(year, month - 1, day + 7 * steps));
    return dt.toISOString().slice(0, 10);
  }

  const monthDelta = cadence === 'annual' ? 12 * steps : cadence === 'quarterly' ? 3 * steps : steps;
  const targetMonthIndex = month - 1 + monthDelta;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, maxDayInMonth);
  return `${targetYear}-${String(normalizedMonth + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function buildMonthGrid(
  year: number,
  monthIndex0: number,
  weekStartsOn: 'sunday' | 'monday' = 'sunday',
): CalendarDayCell[] {
  const firstOfMonth = new Date(Date.UTC(year, monthIndex0, 1));
  const rawWeekday = firstOfMonth.getUTCDay(); // 0 (Sun) - 6 (Sat)
  const startOffset =
    weekStartsOn === 'monday' ? (rawWeekday + 6) % 7 : rawWeekday;
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < 42; i++) {
    const dayOffset = i - startOffset;
    const cellDate = new Date(Date.UTC(year, monthIndex0, 1 + dayOffset));
    const y = cellDate.getUTCFullYear();
    const m = String(cellDate.getUTCMonth() + 1).padStart(2, '0');
    const d = String(cellDate.getUTCDate()).padStart(2, '0');
    cells.push({
      dateKey: `${y}-${m}-${d}`,
      dayNumber: cellDate.getUTCDate(),
      inCurrentMonth: cellDate.getUTCMonth() === monthIndex0,
    });
  }
  return cells;
}

export function getUnifiedReminders(
  events: FamilyEvent[],
  bills: FamilyBill[],
  medical: MedicalRecord[],
  referenceDateIso: string,
  options?: {
    currency?: Currency;
    includeEvents?: boolean;
    includeBills?: boolean;
    includeMedical?: boolean;
  },
): UnifiedReminder[] {
  const includeEvents = options?.includeEvents ?? true;
  const includeBills = options?.includeBills ?? true;
  const includeMedical = options?.includeMedical ?? true;
  const refDay = referenceDateIso.slice(0, 10);
  const reminders: UnifiedReminder[] = [];

  if (includeEvents) {
    for (const ev of events) {
      if (ev.status !== 'upcoming') continue;
      const evDay = ev.startIso.slice(0, 10);
      if (evDay >= refDay) {
        reminders.push({
          id: `rem-ev-${ev.id}`,
          source: 'event',
          title: ev.title,
          dueLabel: `${evDay} · ${ev.reminderMinutes}m alert`,
          urgency: evDay === refDay ? 'soon' : 'normal',
          targetSection: 'calendar',
        });
      }
    }
  }

  if (includeBills) {
    for (const bill of bills) {
      if (bill.status === 'paid') continue;
      reminders.push({
        id: `rem-bill-${bill.id}`,
        source: 'bill',
        title: `${bill.title} (${formatCurrencyCents(bill.amountCents, options?.currency)})`,
        dueLabel: `Due ${bill.dueDate}`,
        urgency: bill.status === 'overdue' ? 'overdue' : bill.dueDate <= refDay ? 'overdue' : 'soon',
        targetSection: 'bills',
      });
    }
  }

  if (includeMedical) {
    for (const rec of medical) {
      if (rec.followUpDate && rec.followUpDate >= refDay) {
        reminders.push({
          id: `rem-med-${rec.id}`,
          source: 'medical',
          title: `${rec.memberName}: ${rec.title}`,
          dueLabel: `Follow-up ${rec.followUpDate}`,
          urgency: rec.followUpDate === refDay ? 'soon' : 'normal',
          targetSection: 'medical',
        });
      }
    }
  }

  const rank: Record<UnifiedReminder['urgency'], number> = {
    overdue: 0,
    soon: 1,
    normal: 2,
  };
  return reminders.sort((a, b) => rank[a.urgency] - rank[b.urgency]).slice(0, 8);
}

export function validateEventInput(input: {
  title: string;
  description: string;
  startIso: string;
  endIso: string;
  memberNames: string[];
}): string | null {
  const title = input.title.trim();
  if (!title) return 'Event title is required.';
  if (title.length > BLUEPRINT_LIMITS.TITLE_MAX) {
    return `Event title cannot exceed ${BLUEPRINT_LIMITS.TITLE_MAX} characters.`;
  }
  if (input.description.trim().length > BLUEPRINT_LIMITS.DESCRIPTION_MAX) {
    return `Description cannot exceed ${BLUEPRINT_LIMITS.DESCRIPTION_MAX} characters.`;
  }
  if (input.startIso.length < 10 || input.endIso.length < 10) {
    return 'Valid start and end dates are required.';
  }
  if (input.endIso < input.startIso) {
    return 'End time cannot be earlier than start time.';
  }
  if (input.memberNames.length > BLUEPRINT_LIMITS.MEMBERS_MAX) {
    return `Cannot assign more than ${BLUEPRINT_LIMITS.MEMBERS_MAX} members.`;
  }
  return null;
}

export function validateBillInput(input: {
  title: string;
  provider: string;
  amountDollars: string;
  previousDollars: string;
  dueDate: string;
}): string | null {
  if (!input.title.trim()) return 'Bill name is required.';
  if (input.title.trim().length > BLUEPRINT_LIMITS.BILL_TITLE_MAX) {
    return `Bill name cannot exceed ${BLUEPRINT_LIMITS.BILL_TITLE_MAX} characters.`;
  }
  if (!input.provider.trim()) return 'Provider name is required.';
  const amount = Number(input.amountDollars);
  const prev = Number(input.previousDollars || '0');
  if (!Number.isFinite(amount) || amount < 0) return 'Enter a valid current amount.';
  if (!Number.isFinite(prev) || prev < 0) return 'Enter a valid previous billing amount.';
  if (!input.dueDate || input.dueDate.length < 8) return 'Due date is required.';
  return null;
}

export function validateMedicalInput(input: {
  memberName: string;
  title: string;
  recordDate: string;
}): string | null {
  if (!input.memberName.trim()) return 'Family member is required.';
  if (!input.title.trim()) return 'Record title is required.';
  if (input.title.trim().length > BLUEPRINT_LIMITS.TITLE_MAX) {
    return `Title cannot exceed ${BLUEPRINT_LIMITS.TITLE_MAX} characters.`;
  }
  if (!input.recordDate || input.recordDate.length < 8) return 'Record date is required.';
  return null;
}

export function validateMemberInput(input: {
  name: string;
  colorHex: string;
  birthYear?: string;
  existingMembers: FamilyPerson[];
  editingId?: string | null;
}): string | null {
  const name = input.name.trim();
  if (!name) return 'Member name is required.';
  if (name.length > BLUEPRINT_LIMITS.NAME_MAX) {
    return `Member name cannot exceed ${BLUEPRINT_LIMITS.NAME_MAX} characters.`;
  }
  const duplicate = input.existingMembers.some(
    (m) => m.id !== input.editingId && m.name.trim().toLowerCase() === name.toLowerCase(),
  );
  if (duplicate) {
    return `A family member named "${name}" already exists.`;
  }
  if (!/^#[0-9a-fA-F]{6}$/.test(input.colorHex.trim())) {
    return 'Choose a valid hex color for this member.';
  }
  if (input.birthYear && input.birthYear.trim()) {
    const yr = Number(input.birthYear.trim());
    if (!Number.isInteger(yr) || yr < 1900 || yr > 2030) {
      return 'Birth year must be a valid 4-digit year (1900–2030).';
    }
  }
  return null;
}

export function billsToCsv(bills: FamilyBill[], currency: Currency = 'USD'): string {
  const header = `Title,Provider,Category,Due Date,Cadence,Current (${currency}),Previous (${currency}),Delta (%),Status,Auto-Pay`;
  const rows = bills.map((b) => {
    const comp = computeBillComparison(b.amountCents, b.previousAmountCents);
    const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
    return [
      escape(b.title),
      escape(b.provider),
      b.category,
      b.dueDate,
      b.cadence,
      (b.amountCents / 100).toFixed(2),
      (b.previousAmountCents / 100).toFixed(2),
      comp.percentChange.toFixed(1),
      b.status,
      b.autoPay ? 'Yes' : 'No',
    ].join(',');
  });
  return [header, ...rows].join('\n');
}
