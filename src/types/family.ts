export type AppSection = 'calendar' | 'scrapbooks' | 'messages' | 'bills' | 'medical' | 'settings';

export type EventCategory = 'family' | 'school' | 'vacation' | 'medical' | 'bill' | 'errand';
export type EventStatus = 'upcoming' | 'completed' | 'cancelled';

export type BillCategory = 'utility' | 'subscription' | 'housing' | 'insurance' | 'school';
export type BillCadence = 'monthly' | 'quarterly' | 'annual';
export type BillStatus = 'pending' | 'paid' | 'overdue';

export type MedicalRecordType = 'checkup' | 'lab' | 'prescription' | 'vaccination';
export type MedicalMemberGroup = 'parent' | 'child';
export type MedicalStatus = 'scheduled' | 'completed';

export type ChatChannel = 'general' | 'weekends' | 'errands';

export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  NAME_MAX: 80,
  TITLE_MAX: 120,
  BILL_TITLE_MAX: 100,
  DESCRIPTION_MAX: 600,
  SUMMARY_MAX: 500,
  CAPTION_MAX: 240,
  MESSAGE_BODY_MAX: 1000,
  PAYLOAD_MAX: 4000,
  MEMBERS_MAX: 10,
} as const;

export type FamilyRole = 'Parent' | 'Child' | 'Guardian' | 'Member';

export interface FamilyWorkspaceInfo {
  familyId: string;
  familyName: string;
  inviteCode: string;
  isOwner: boolean;
}

export interface FamilyPerson {
  id: string;
  name: string;
  role: FamilyRole;
  colorHex: string;
  avatarUrl?: string;
  birthYear?: number;
  authorId?: string;
}

export interface FamilyEvent {
  id: string;
  title: string;
  description: string;
  startIso: string;
  endIso: string;
  allDay: boolean;
  category: EventCategory;
  memberNames: string[];
  reminderMinutes: number;
  status: EventStatus;
  googleEventId: string;
  authorId: string;
  recurrence?: 'none' | 'weekly' | 'monthly';
}

export interface ScrapbookItem {
  id: string;
  mediaType: 'photo' | 'video';
  url: string;
  caption: string;
  takenAt: string;
  authorName: string;
  authorId: string;
}

export interface ScrapbookAlbum {
  id: string;
  title: string;
  eventDate: string;
  location: string;
  coverUrl: string;
  summary: string;
  eventId: string;
  authorId: string;
  items: ScrapbookItem[];
}

export interface FamilyMessage {
  id: string;
  channel: ChatChannel;
  body: string;
  authorName: string;
  authorId: string;
  attachmentLabel: string;
  createdAtIso: string;
}

export interface FamilyBill {
  id: string;
  title: string;
  provider: string;
  category: BillCategory;
  amountCents: number;
  previousAmountCents: number;
  dueDate: string;
  cadence: BillCadence;
  status: BillStatus;
  reminderDaysBefore: number;
  autoPay: boolean;
  authorId: string;
}

export interface MedicalSensitiveDetails {
  notes: string;
  dosageOrLot: string;
  findings: string;
}

export interface MedicalRecord {
  id: string;
  memberName: string;
  memberGroup: MedicalMemberGroup;
  recordType: MedicalRecordType;
  title: string;
  provider: string;
  recordDate: string;
  followUpDate: string;
  encryptedPayload: string;
  isEncrypted: boolean;
  status: MedicalStatus;
  authorId: string;
  // Local convenience when unlocked in memory
  decryptedDetails?: MedicalSensitiveDetails;
}

export interface UnifiedReminder {
  id: string;
  source: 'event' | 'bill' | 'medical';
  title: string;
  dueLabel: string;
  urgency: 'normal' | 'soon' | 'overdue';
  targetSection: AppSection;
}
