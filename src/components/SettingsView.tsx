import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Bell,
  Calendar,
  Check,
  Laptop,
  LogOut,
  Moon,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sun,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { FamilyPerson, FamilyRole, FamilyWorkspaceInfo } from '../types/family';
import { validateMemberInput } from '../utils/familyLogic';
import { EffectiveTheme, ThemePreference } from '../utils/theme';
import {
  MEMBER_COLOR_PALETTE,
  TimeFormatPreference,
  UserPreferences,
  WeekStartDay,
} from '../utils/preferences';

interface SettingsViewProps {
  themePreference: ThemePreference;
  effectiveTheme: EffectiveTheme;
  systemPrefersDark: boolean;
  onChangeTheme: (pref: ThemePreference) => void;
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onResetPreferences: () => void;
  members: FamilyPerson[];
  currentMemberName: string;
  onChangeCurrentMember?: (name: string) => void;
  onAddMember: (member: Omit<FamilyPerson, 'id'>) => void;
  onEditMember: (member: FamilyPerson) => void;
  onDeleteMember: (memberId: string) => void;
  user: User | null;
  hasGoogleToken: boolean;
  isSyncingGoogle: boolean;
  googleSyncStatus: string;
  onGoogleSignIn: () => void;
  onSignOut: () => void;
  onRequestGoogleSyncPull: () => void;
  workspaceInfo?: FamilyWorkspaceInfo | null;
  onJoinFamilyByInviteCode?: (code: string) => Promise<void>;
  onRegenerateInviteCode?: () => Promise<void>;
}

const ROLE_OPTIONS: FamilyRole[] = ['Parent', 'Child', 'Guardian', 'Member'];

const THEME_OPTIONS: {
  id: ThemePreference;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    id: 'system',
    label: 'System',
    description: 'Match your device setting',
    icon: Laptop,
  },
  {
    id: 'light',
    label: 'Light',
    description: 'Warm daylight palette',
    icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Low-glare night palette',
    icon: Moon,
  },
];

interface ToggleRowProps {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onToggle: () => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  id,
  label,
  description,
  checked,
  onToggle,
}) => (
  <div className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="block text-sm font-medium text-slate-900 dark:text-slate-100 cursor-pointer"
      >
        {label}
      </label>
      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{description}</p>
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onToggle}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
        checked
          ? 'bg-teal-700 border-teal-700'
          : 'bg-slate-200 dark:bg-slate-700 border-slate-300 dark:border-slate-600'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const SettingsView: React.FC<SettingsViewProps> = ({
  themePreference,
  effectiveTheme,
  systemPrefersDark,
  onChangeTheme,
  preferences,
  onUpdatePreferences,
  onResetPreferences,
  members,
  currentMemberName,
  onChangeCurrentMember,
  onAddMember,
  onEditMember,
  onDeleteMember,
  user,
  hasGoogleToken,
  isSyncingGoogle,
  googleSyncStatus,
  onGoogleSignIn,
  onSignOut,
  onRequestGoogleSyncPull,
  workspaceInfo = null,
  onJoinFamilyByInviteCode,
  onRegenerateInviteCode,
}) => {
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [inviteCodeInput, setInviteCodeInput] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [memberModalOpen, setMemberModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<FamilyPerson | null>(null);
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<FamilyRole>('Parent');
  const [memberColorHex, setMemberColorHex] = useState<string>(MEMBER_COLOR_PALETTE[0].hex);
  const [memberBirthYear, setMemberBirthYear] = useState('');
  const [memberError, setMemberError] = useState<string | null>(null);

  useEffect(() => {
    if (!memberModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMemberModalOpen(false);
        setEditingMember(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [memberModalOpen]);

  const openAddMemberModal = () => {
    const usedColors = new Set(members.map((m) => m.colorHex.toLowerCase()));
    const nextColor =
      MEMBER_COLOR_PALETTE.find((c) => !usedColors.has(c.hex.toLowerCase()))?.hex ||
      MEMBER_COLOR_PALETTE[members.length % MEMBER_COLOR_PALETTE.length].hex;
    setEditingMember(null);
    setMemberName('');
    setMemberRole('Member');
    setMemberColorHex(nextColor);
    setMemberBirthYear('');
    setMemberError(null);
    setMemberModalOpen(true);
  };

  const openEditMemberModal = (member: FamilyPerson) => {
    setEditingMember(member);
    setMemberName(member.name);
    setMemberRole(member.role);
    setMemberColorHex(member.colorHex);
    setMemberBirthYear(member.birthYear ? String(member.birthYear) : '');
    setMemberError(null);
    setMemberModalOpen(true);
  };

  const handleSubmitMember = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateMemberInput({
      name: memberName,
      colorHex: memberColorHex,
      birthYear: memberBirthYear,
      existingMembers: members,
      editingId: editingMember?.id ?? null,
    });
    if (err) {
      setMemberError(err);
      return;
    }

    const trimmedName = memberName.trim();
    const parsedYear = memberBirthYear.trim() ? Number(memberBirthYear.trim()) : undefined;

    if (editingMember) {
      onEditMember({
        ...editingMember,
        name: trimmedName,
        role: memberRole,
        colorHex: memberColorHex,
        birthYear: parsedYear,
      });
      setStatusNotice(`Updated ${trimmedName} (${memberRole}).`);
    } else {
      onAddMember({
        name: trimmedName,
        role: memberRole,
        colorHex: memberColorHex,
        birthYear: parsedYear,
      });
      setStatusNotice(`Added ${trimmedName} to your household.`);
    }

    setMemberModalOpen(false);
    setEditingMember(null);
    setMemberError(null);
  };

  const handleRemoveMember = (member: FamilyPerson) => {
    if (members.length <= 1) return;
    onDeleteMember(member.id);
    setStatusNotice(`Removed ${member.name} from household profiles.`);
  };

  const handleReset = () => {
    onResetPreferences();
    setStatusNotice('Preferences and theme restored to system defaults.');
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {statusNotice ? (
        <div
          role="status"
          className="bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-xs text-teal-900 dark:text-teal-200"
        >
          <span>{statusNotice}</span>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="font-medium underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {/* 1. Appearance */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Appearance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose how ConvoCalendar looks on this device. System is selected by default (currently{' '}
              {systemPrefersDark ? 'dark' : 'light'}).
            </p>
          </div>
          <span className="text-xs font-medium text-teal-700 dark:text-teal-400 capitalize whitespace-nowrap">
            Active: {effectiveTheme}
          </span>
        </div>

        <div
          role="group"
          aria-label="Theme preference"
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
        >
          {THEME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const selected = themePreference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTheme(opt.id)}
                aria-pressed={selected}
                className={`flex items-start gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                  selected
                    ? 'border-teal-700 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/50'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    selected
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {opt.label}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {opt.description}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Household Profile & Calendar Defaults */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Users className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Household &amp; Profile
            </h2>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-household-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Household Name
            </label>
            <input
              id="settings-household-name"
              type="text"
              maxLength={60}
              value={preferences.householdName}
              onChange={(e) => onUpdatePreferences({ householdName: e.target.value })}
              placeholder="e.g., Garcia-Lin Household"
              className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {onChangeCurrentMember ? (
            <div className="space-y-1.5">
              <label
                htmlFor="settings-active-member"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Active Family Member (Local Workspace)
              </label>
              <select
                id="settings-active-member"
                value={currentMemberName}
                onChange={(e) => onChangeCurrentMember(e.target.value)}
                className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                {members.map((m) => (
                  <option key={m.id} value={m.name}>
                    {m.name} ({m.role})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="space-y-2.5 pt-1">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Household Members ({members.length})
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Used for calendar color tags, member filters, messaging senders, and health records.
                </p>
              </div>
              <button
                type="button"
                onClick={openAddMemberModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add Member</span>
              </button>
            </div>

            <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-lg px-3">
              {members.map((m) => (
                <li
                  key={m.id}
                  className="py-2.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="w-3 h-3 rounded-full shrink-0 border border-black/10 dark:border-white/15"
                      style={{ backgroundColor: m.colorHex }}
                    />
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {m.name}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {m.role}
                        {m.birthYear ? ` · b. ${m.birthYear}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditMemberModal(m)}
                      aria-label={`Edit member ${m.name}`}
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveMember(m)}
                      disabled={members.length <= 1}
                      aria-label={`Remove member ${m.name}`}
                      title={
                        members.length <= 1
                          ? 'At least one family member is required'
                          : `Remove ${m.name}`
                      }
                      className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Calendar className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Calendar &amp; Billing Defaults
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="settings-week-start"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Week Starts On
              </label>
              <select
                id="settings-week-start"
                value={preferences.weekStartsOn}
                onChange={(e) =>
                  onUpdatePreferences({ weekStartsOn: e.target.value as WeekStartDay })
                }
                className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="sunday">Sunday</option>
                <option value="monday">Monday</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-time-format"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Time Format
              </label>
              <select
                id="settings-time-format"
                value={preferences.timeFormat}
                onChange={(e) =>
                  onUpdatePreferences({ timeFormat: e.target.value as TimeFormatPreference })
                }
                className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="24h">24-hour (17:30)</option>
                <option value="12h">12-hour (5:30 PM)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-default-reminder"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Default Event Reminder
              </label>
              <select
                id="settings-default-reminder"
                value={preferences.defaultReminderMinutes}
                onChange={(e) =>
                  onUpdatePreferences({ defaultReminderMinutes: Number(e.target.value) })
                }
                className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value={15}>15 minutes before</option>
                <option value={60}>1 hour before</option>
                <option value={120}>2 hours before</option>
                <option value={1440}>1 day before</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="settings-bill-lead"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Bill Due Alert Lead Time
              </label>
              <select
                id="settings-bill-lead"
                value={preferences.billReminderDaysBefore}
                onChange={(e) =>
                  onUpdatePreferences({ billReminderDaysBefore: Number(e.target.value) })
                }
                className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value={3}>3 days before due date</option>
                <option value={5}>5 days before due date</option>
                <option value={7}>7 days before due date</option>
                <option value={14}>14 days before due date</option>
              </select>
            </div>
          </div>
        </section>
      </div>

      {/* 3. Notifications & Privacy / Sync */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <Bell className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Reminders &amp; Notifications
            </h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <ToggleRow
              id="toggle-event-alerts"
              label="Activity & Event Alerts"
              description="Show upcoming household activities in the unified reminders feed."
              checked={preferences.notifyEventAlerts}
              onToggle={() =>
                onUpdatePreferences({ notifyEventAlerts: !preferences.notifyEventAlerts })
              }
            />
            <ToggleRow
              id="toggle-bill-alerts"
              label="Recurring Bill Due Alerts"
              description="Highlight pending and overdue utilities and subscriptions."
              checked={preferences.notifyBillDueAlerts}
              onToggle={() =>
                onUpdatePreferences({ notifyBillDueAlerts: !preferences.notifyBillDueAlerts })
              }
            />
            <ToggleRow
              id="toggle-medical-alerts"
              label="Health & Vaccine Follow-Up Alerts"
              description="Remind the family of upcoming pediatric boosters and checkups."
              checked={preferences.notifyMedicalFollowUps}
              onToggle={() =>
                onUpdatePreferences({
                  notifyMedicalFollowUps: !preferences.notifyMedicalFollowUps,
                })
              }
            />
          </div>
        </section>

        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
            <ShieldCheck className="w-4 h-4 text-teal-700 dark:text-teal-400" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Privacy, Encryption &amp; Sync
            </h2>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            <ToggleRow
              id="toggle-auto-encrypt"
              label="Encrypt New Health Records by Default"
              description="Pre-select client-side AES-256-GCM encryption when adding checkups or labs."
              checked={preferences.autoEncryptMedicalRecords}
              onToggle={() =>
                onUpdatePreferences({
                  autoEncryptMedicalRecords: !preferences.autoEncryptMedicalRecords,
                })
              }
            />
            <ToggleRow
              id="toggle-auto-gcal"
              label="Auto-Sync Google Calendar Events"
              description="Allow periodic Google Calendar import when a Google account is linked."
              checked={preferences.autoSyncGoogleCalendar}
              onToggle={() =>
                onUpdatePreferences({
                  autoSyncGoogleCalendar: !preferences.autoSyncGoogleCalendar,
                })
              }
            />
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Household Sharing &amp; Invite Code
            </h4>
            {user && workspaceInfo ? (
              <div className="space-y-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Workspace: <strong className="text-slate-800 dark:text-slate-200">{workspaceInfo.name}</strong>
                    </p>
                    <p className="text-sm font-mono font-bold tracking-wider text-teal-700 dark:text-teal-400 mt-0.5">
                      {workspaceInfo.inviteCode}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(workspaceInfo.inviteCode);
                        setCopiedInvite(true);
                        window.setTimeout(() => setCopiedInvite(false), 1800);
                      }}
                      className="px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      {copiedInvite ? 'Copied!' : 'Copy Code'}
                    </button>
                    {workspaceInfo.isOwner && onRegenerateInviteCode ? (
                      <button
                        type="button"
                        disabled={inviteBusy}
                        onClick={async () => {
                          setInviteBusy(true);
                          setInviteFeedback('');
                          try {
                            await onRegenerateInviteCode();
                            setInviteFeedback('Generated a new household invite code.');
                          } catch (err) {
                            setInviteFeedback(err instanceof Error ? err.message : 'Unable to rotate invite code.');
                          } finally {
                            setInviteBusy(false);
                          }
                        }}
                        className="px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                      >
                        Rotate Code
                      </button>
                    ) : null}
                  </div>
                </div>

                {onJoinFamilyByInviteCode ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!inviteCodeInput.trim()) return;
                      setInviteBusy(true);
                      setInviteFeedback('');
                      try {
                        await onJoinFamilyByInviteCode(inviteCodeInput);
                        setInviteFeedback('Joined family workspace!');
                        setInviteCodeInput('');
                      } catch (err) {
                        setInviteFeedback(err instanceof Error ? err.message : 'Could not join workspace.');
                      } finally {
                        setInviteBusy(false);
                      }
                    }}
                    className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-700/80"
                  >
                    <input
                      type="text"
                      value={inviteCodeInput}
                      onChange={(e) => setInviteCodeInput(e.target.value)}
                      placeholder="Enter partner invite code (e.g. HL8K2A9)"
                      className="flex-1 min-w-[180px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={inviteBusy || inviteCodeInput.trim().length < 6}
                      className="px-3 py-1.5 min-h-[34px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                    >
                      Join Family
                    </button>
                  </form>
                ) : null}

                {inviteFeedback ? (
                  <p className="text-xs text-teal-700 dark:text-teal-400 font-medium">
                    {inviteFeedback}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sign in with Google above to generate a shareable household invite code or join an existing family workspace.
              </p>
            )}
          </div>

          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <div className="text-xs text-slate-600 dark:text-slate-400">
              {user
                ? `Connected account: ${user.email || user.displayName}`
                : 'Currently in Local Family Workspace mode.'}
              {googleSyncStatus ? (
                <p className="text-teal-700 dark:text-teal-400 mt-1 font-medium">
                  {googleSyncStatus}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onRequestGoogleSyncPull}
                disabled={isSyncingGoogle}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGoogle ? 'animate-spin' : ''}`} />
                <span>{hasGoogleToken ? 'Sync Google Calendar' : 'Connect Google Calendar'}</span>
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoogleSignIn}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
                >
                  <span>Sign in with Google</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 ml-auto cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Defaults</span>
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Add / Edit Family Member Modal */}
      {memberModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-modal-title"
        >
          <form
            onSubmit={handleSubmitMember}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3
                id="member-modal-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingMember ? 'Edit Family Member' : 'Add Family Member'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setMemberModalOpen(false);
                  setEditingMember(null);
                }}
                aria-label="Close member dialog"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {memberError ? (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-300"
              >
                {memberError}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="member-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Member Name
              </label>
              <input
                id="member-name-input"
                type="text"
                maxLength={40}
                value={memberName}
                onChange={(e) => setMemberName(e.target.value)}
                placeholder="e.g., Sofia"
                className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="member-role-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Role
                </label>
                <select
                  id="member-role-select"
                  value={memberRole}
                  onChange={(e) => setMemberRole(e.target.value as FamilyRole)}
                  className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                >
                  {ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="member-birth-year-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Birth Year (optional)
                </label>
                <input
                  id="member-birth-year-input"
                  type="number"
                  min={1900}
                  max={2030}
                  value={memberBirthYear}
                  onChange={(e) => setMemberBirthYear(e.target.value)}
                  placeholder="e.g., 2018"
                  className="w-full px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  Assigned Color
                </span>
                <span className="text-[11px] font-mono-nums text-slate-500 dark:text-slate-400 uppercase">
                  {memberColorHex}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {MEMBER_COLOR_PALETTE.map((swatch) => {
                  const selected =
                    memberColorHex.toLowerCase() === swatch.hex.toLowerCase();
                  return (
                    <button
                      key={swatch.hex}
                      type="button"
                      onClick={() => setMemberColorHex(swatch.hex)}
                      aria-label={swatch.label}
                      aria-pressed={selected}
                      className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                        selected
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-slate-100 dark:ring-offset-slate-900 scale-105'
                          : 'hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {selected ? <Check className="w-4 h-4 text-white" /> : null}
                    </button>
                  );
                })}
                <label
                  className="inline-flex items-center gap-1.5 pl-1 text-xs text-slate-600 dark:text-slate-300 cursor-pointer"
                  title="Pick a custom color"
                >
                  <input
                    type="color"
                    aria-label="Custom member color"
                    value={memberColorHex}
                    onChange={(e) => setMemberColorHex(e.target.value)}
                    className="w-8 h-8 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer p-0.5"
                  />
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setMemberModalOpen(false);
                  setEditingMember(null);
                }}
                className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
              >
                {editingMember ? 'Update Member' : 'Save Member'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
