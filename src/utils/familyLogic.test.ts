import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addDateCadence,
  billsToCsv,
  buildMonthGrid,
  computeBillComparison,
  formatCurrencyCents,
  getEventDateSpanKeys,
  getTodayDateKey,
  getUnifiedReminders,
  summarizeMonthlyBills,
  validateBillInput,
  validateEventInput,
  validateMemberInput,
} from './familyLogic';
import { resolveEffectiveTheme } from './theme';
import {
  DEFAULT_PREFERENCES,
  formatTimeLabel,
  sanitizePreferences,
} from './preferences';
import { decryptMedicalPayload, encryptMedicalPayload, isCiphertextPayload } from './crypto';
import { FamilyBill, FamilyEvent, MedicalRecord } from '../types/family';

test('resolveEffectiveTheme defaults to system preference and honors explicit overrides', () => {
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
});

test('sanitizePreferences and formatTimeLabel normalize settings safely', () => {
  const sanitized = sanitizePreferences({
    householdName: '  Convocar Home  ',
    weekStartsOn: 'monday',
    timeFormat: '12h',
    defaultReminderMinutes: 9999,
  });
  assert.equal(sanitized.householdName, 'Convocar Home');
  assert.equal(sanitized.weekStartsOn, 'monday');
  assert.equal(sanitized.timeFormat, '12h');
  assert.equal(sanitized.defaultReminderMinutes, DEFAULT_PREFERENCES.defaultReminderMinutes);
  assert.equal(formatTimeLabel('17:30', '12h'), '5:30 PM');
  assert.equal(formatTimeLabel('09:05', '12h'), '9:05 AM');
  assert.equal(formatTimeLabel('17:30', '24h'), '17:30');
});

test('buildMonthGrid supports Monday-first week layout', () => {
  // Dec 1, 2026 is a Tuesday, so Monday-first grid starts on Nov 30, 2026
  const mondayGrid = buildMonthGrid(2026, 11, 'monday');
  assert.equal(mondayGrid.length, 42);
  assert.equal(mondayGrid[0].dateKey, '2026-11-30');
  assert.equal(mondayGrid[1].dateKey, '2026-12-01');
});

test('billsToCsv formats billing comparison rows safely', () => {
  const csv = billsToCsv([
    {
      id: 'b1',
      title: 'Electricity, Home',
      provider: 'PG&E',
      category: 'utility',
      amountCents: 15000,
      previousAmountCents: 12000,
      dueDate: '2026-12-10',
      cadence: 'monthly',
      status: 'pending',
      reminderDaysBefore: 5,
      autoPay: true,
      authorId: 'u1',
    },
  ]);
  assert.match(csv, /^Title,Provider,Category/);
  assert.match(csv, /"Electricity, Home","PG&E",utility,2026-12-10,monthly,150\.00,120\.00,25\.0,pending,Yes/);
});

test('computeBillComparison calculates positive, negative, and zero deltas accurately', () => {
  const higher = computeBillComparison(18450, 15000);
  assert.equal(higher.deltaCents, 3450);
  assert.equal(higher.percentChange, 23);
  assert.equal(higher.direction, 'up');

  const lower = computeBillComparison(8000, 10000);
  assert.equal(lower.deltaCents, -2000);
  assert.equal(lower.percentChange, -20);
  assert.equal(lower.direction, 'down');

  const flat = computeBillComparison(4500, 4500);
  assert.equal(flat.deltaCents, 0);
  assert.equal(flat.direction, 'flat');
});

test('summarizeMonthlyBills aggregates current, previous, pending, and overdue totals', () => {
  const bills: FamilyBill[] = [
    {
      id: 'b1',
      title: 'Electricity',
      provider: 'Pacific Grid',
      category: 'utility',
      amountCents: 14000,
      previousAmountCents: 12000,
      dueDate: '2026-12-10',
      cadence: 'monthly',
      status: 'pending',
      reminderDaysBefore: 5,
      autoPay: false,
      authorId: 'u1',
    },
    {
      id: 'b2',
      title: 'Fiber Internet',
      provider: 'Sonic',
      category: 'utility',
      amountCents: 6000,
      previousAmountCents: 6000,
      dueDate: '2026-12-03',
      cadence: 'monthly',
      status: 'paid',
      reminderDaysBefore: 3,
      autoPay: true,
      authorId: 'u1',
    },
    {
      id: 'b3',
      title: 'Water',
      provider: 'City Water',
      category: 'utility',
      amountCents: 5000,
      previousAmountCents: 4500,
      dueDate: '2026-12-01',
      cadence: 'monthly',
      status: 'overdue',
      reminderDaysBefore: 5,
      autoPay: false,
      authorId: 'u1',
    },
  ];

  const summary = summarizeMonthlyBills(bills);
  assert.equal(summary.currentTotalCents, 25000);
  assert.equal(summary.previousTotalCents, 22500);
  assert.equal(summary.pendingCents, 19000);
  assert.equal(summary.paidCount, 1);
  assert.equal(summary.overdueCount, 1);
});

test('buildMonthGrid produces 42 cells starting on Sunday with accurate month flags', () => {
  const grid = buildMonthGrid(2026, 11); // December 2026
  assert.equal(grid.length, 42);
  const dec1 = grid.find((c) => c.dateKey === '2026-12-01');
  assert.ok(dec1);
  assert.equal(dec1.inCurrentMonth, true);
  assert.equal(dec1.dayNumber, 1);
});

test('getUnifiedReminders orders overdue bills ahead of upcoming events and medical follow-ups', () => {
  const events: FamilyEvent[] = [
    {
      id: 'e1',
      title: 'Winter Recital',
      description: '',
      startIso: '2026-12-12T17:00',
      endIso: '2026-12-12T19:00',
      allDay: false,
      category: 'school',
      memberNames: ['Maya'],
      reminderMinutes: 60,
      status: 'upcoming',
      googleEventId: '',
      authorId: 'u1',
    },
  ];
  const bills: FamilyBill[] = [
    {
      id: 'b1',
      title: 'Gas Utility',
      provider: 'PG&E',
      category: 'utility',
      amountCents: 9200,
      previousAmountCents: 8000,
      dueDate: '2026-12-04',
      cadence: 'monthly',
      status: 'overdue',
      reminderDaysBefore: 3,
      autoPay: false,
      authorId: 'u1',
    },
  ];
  const medical: MedicalRecord[] = [
    {
      id: 'm1',
      memberName: 'Leo',
      memberGroup: 'child',
      recordType: 'vaccination',
      title: 'Annual Flu & Booster',
      provider: 'Bay Pediatrics',
      recordDate: '2026-11-15',
      followUpDate: '2026-12-15',
      encryptedPayload: '{}',
      isEncrypted: false,
      status: 'scheduled',
      authorId: 'u1',
    },
  ];

  const reminders = getUnifiedReminders(events, bills, medical, '2026-12-05T10:00:00Z');
  assert.equal(reminders.length, 3);
  assert.equal(reminders[0].source, 'bill');
  assert.equal(reminders[0].urgency, 'overdue');
});

test('validation helpers enforce required fields and bounds', () => {
  assert.ok(
    validateEventInput({
      title: '   ',
      description: '',
      startIso: '2026-12-10T10:00',
      endIso: '2026-12-10T11:00',
      memberNames: ['Elena'],
    }),
  );
  assert.equal(
    validateEventInput({
      title: 'Family Dinner',
      description: 'Pasta night',
      startIso: '2026-12-10T18:00',
      endIso: '2026-12-10T20:00',
      memberNames: ['Elena', 'Marco'],
    }),
    null,
  );
  assert.ok(
    validateBillInput({
      title: 'Electric',
      provider: 'PG&E',
      amountDollars: '-10',
      previousDollars: '50',
      dueDate: '2026-12-15',
    }),
  );
});

test('AES-GCM medical encryption roundtrips with correct passphrase and rejects wrong passphrase', async () => {
  const secretDetails = {
    notes: 'Mild seasonal allergy; prescribe loratadine as needed.',
    dosageOrLot: 'Lot #VX-2094B',
    findings: 'CBC normal, Vitamin D 38 ng/mL',
  };
  const cipher = await encryptMedicalPayload(secretDetails, 'hearth-family-2026');
  assert.equal(isCiphertextPayload(cipher), true);
  assert.equal(cipher.includes('loratadine'), false);

  const decrypted = await decryptMedicalPayload(cipher, 'hearth-family-2026');
  assert.deepEqual(decrypted, secretDetails);

  await assert.rejects(() => decryptMedicalPayload(cipher, 'wrong-passphrase'));
});

test('validateMemberInput enforces unique names, hex color, and birth year bounds', () => {
  const existing = [
    { id: 'm1', name: 'Elena', role: 'Parent' as const, colorHex: '#0f766e' },
    { id: 'm2', name: 'Leo', role: 'Child' as const, colorHex: '#b45309', birthYear: 2016 },
  ];

  assert.ok(
    validateMemberInput({
      name: '   ',
      colorHex: '#0f766e',
      existingMembers: existing,
    }),
  );

  assert.ok(
    validateMemberInput({
      name: 'elena',
      colorHex: '#1d4ed8',
      existingMembers: existing,
    }),
  );

  assert.equal(
    validateMemberInput({
      name: 'Elena',
      colorHex: '#1d4ed8',
      existingMembers: existing,
      editingId: 'm1',
    }),
    null,
  );

  assert.ok(
    validateMemberInput({
      name: 'Sofia',
      colorHex: 'teal',
      existingMembers: existing,
    }),
  );

  assert.ok(
    validateMemberInput({
      name: 'Sofia',
      colorHex: '#be123c',
      birthYear: '1850',
      existingMembers: existing,
    }),
  );

  assert.equal(
    validateMemberInput({
      name: 'Sofia',
      colorHex: '#be123c',
      birthYear: '1992',
      existingMembers: existing,
    }),
    null,
  );
});

test('getTodayDateKey, getEventDateSpanKeys, and addDateCadence handle multi-day and recurring dates', () => {
  assert.equal(getTodayDateKey(new Date(2026, 11, 9)), '2026-12-09');
  assert.deepEqual(
    getEventDateSpanKeys('2026-12-20T09:00', '2026-12-22T17:00'),
    ['2026-12-20', '2026-12-21', '2026-12-22'],
  );
  assert.equal(addDateCadence('2026-12-09', 'weekly', 2), '2026-12-23');
  assert.equal(addDateCadence('2026-01-31', 'monthly', 1), '2026-02-28');
  assert.equal(addDateCadence('2026-12-05', 'quarterly', 1), '2027-03-05');
});


test('currency is validated and applied consistently without converting bill amounts', () => {
  assert.equal(DEFAULT_PREFERENCES.currency, 'PHP');
  assert.equal(sanitizePreferences({currency: 'JPY'}).currency, 'JPY');
  assert.equal(sanitizePreferences({currency: 'bad' as never}).currency, 'PHP');
  assert.equal(formatCurrencyCents(123456, 'PHP'), '₱1,234.56');
  assert.equal(formatCurrencyCents(120000, 'JPY'), '¥1,200');
  assert.equal(formatCurrencyCents(120050, 'JPY'), '¥1,200.5');
  assert.equal(computeBillComparison(0, 0, 'EUR').formattedDelta, '€0.00');
  assert.match(computeBillComparison(200, 100, 'PHP').formattedDelta, /₱1\.00/);
  const bill: FamilyBill = {
    id: 'a', title: 'Rent', provider: 'Test', category: 'housing', amountCents: 15000,
    previousAmountCents: 12000, dueDate: '2026-12-28', cadence: 'monthly',
    status: 'pending', reminderDaysBefore: 5, autoPay: false, authorId: 'owner',
  };
  const csv = billsToCsv([bill], 'PHP');
  assert.ok(csv.includes('Current (PHP),Previous (PHP)'));
  assert.ok(csv.includes('150.00,120.00'));
  const reminders = getUnifiedReminders([], [bill], [], '2026-12-23', {currency:'PHP'});
  assert.equal(reminders[0].title, 'Rent (₱150.00)');
});
