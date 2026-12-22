import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  Bell,
  BookOpen,
  Calendar,
  HeartPulse,
  LogOut,
  MessageSquare,
  Receipt,
  Settings,
  Shield,
} from 'lucide-react';
import { BillsView } from './components/BillsView';
import { CalendarView } from './components/CalendarView';
import { ConfirmDialog } from './components/ConfirmDialog';
import { ErrorBoundary } from './components/ErrorBoundary';
import { GoogleSignInButton } from './components/GoogleSignInButton';
import { MedicalView } from './components/MedicalView';
import { MessagesView } from './components/MessagesView';
import { ScrapbookView } from './components/ScrapbookView';
import { SettingsView } from './components/SettingsView';
import {
  SEED_BILLS,
  SEED_EVENTS,
  SEED_MEDICAL,
  SEED_MEMBERS,
  SEED_MESSAGES,
  SEED_SCRAPBOOKS,
} from './data/seedData';
import {
  addScrapbookMediaItem,
  ensureFamilyWorkspace,
  joinFamilyByInviteCode,
  markFamilyBillPaid,
  regenerateFamilyInviteCode,
  removeFamilyBill,
  removeFamilyEvent,
  removeFamilyProfile,
  removeMedicalRecord,
  saveFamilyBill,
  saveFamilyEvent,
  saveFamilyProfile,
  saveMedicalRecord,
  saveScrapbookAlbum,
  sendFamilyMessage,
  subscribeFamilyBills,
  subscribeFamilyEvents,
  subscribeFamilyMessages,
  subscribeFamilyProfiles,
  subscribeMedicalRecords,
  subscribeScrapbooks,
  updateFamilyBillDetails,
  updateFamilyEventDetails,
  updateFamilyEventFields,
  updateFamilyProfile,
  updateMedicalRecordDetails,
  updateMedicalRecordStatus,
} from './services/familyStore';
import {
  getAccessToken,
  googleSignIn,
  initAuth,
  logout,
  uploadScrapbookMediaFile,
} from './services/firebaseClient';
import { fetchGoogleCalendarEvents, pushEventToGoogleCalendar } from './services/googleCalendar';
import {
  AppSection,
  FamilyBill,
  FamilyEvent,
  FamilyMessage,
  FamilyPerson,
  FamilyWorkspaceInfo,
  MedicalRecord,
  ScrapbookAlbum,
  ScrapbookItem,
} from './types/family';
import { addDateCadence, getTodayDateKey, getUnifiedReminders } from './utils/familyLogic';
import {
  applyThemeToDocument,
  getStoredThemePreference,
  resolveEffectiveTheme,
  saveThemePreference,
  ThemePreference,
} from './utils/theme';
import {
  DEFAULT_PREFERENCES,
  getStoredMembers,
  getStoredPreferences,
  saveMembers,
  savePreferences,
  UserPreferences,
} from './utils/preferences';

const NAV_ITEMS: { id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'scrapbooks', label: 'Memories', icon: BookOpen },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'bills', label: 'Bills', icon: Receipt },
  { id: 'medical', label: 'Health', icon: HeartPulse },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const SECTION_HEADINGS: Record<AppSection, { title: string; subtitle: string }> = {
  calendar: {
    title: 'Shared Family Calendar',
    subtitle: 'Real-time schedules, reminders, and Google Calendar sync across your household.',
  },
  scrapbooks: {
    title: 'Digital Scrapbooks',
    subtitle: 'Post-activity photos and videos gathered into collective family albums.',
  },
  messages: {
    title: 'Family Messaging',
    subtitle: 'Coordinate pickups, weekend plans, and shared reminders in one place.',
  },
  bills: {
    title: 'Bills & Billing Comparisons',
    subtitle: 'Track recurring utilities and subscriptions against previous statements.',
  },
  medical: {
    title: 'Health & Immunization Vault',
    subtitle: 'Checkups, lab results, prescriptions, and child vaccines with client-side encryption.',
  },
  settings: {
    title: 'Settings & Preferences',
    subtitle: 'Manage appearance, household defaults, alert preferences, and Google sync.',
  },
};

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function ConvoCalendarApp() {
  const [activeSection, setActiveSection] = useState<AppSection>('calendar');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayDateKey());
  const [activeAlbumId, setActiveAlbumId] = useState<string | null>(null);

  // Theme state (defaults to system preference)
  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    getStoredThemePreference(),
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const effectiveTheme = resolveEffectiveTheme(themePreference, systemPrefersDark);

  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
  }, [effectiveTheme]);

  const handleChangeTheme = (pref: ThemePreference) => {
    setThemePreference(pref);
    saveThemePreference(pref);
  };

  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    getStoredPreferences(),
  );

  const handleUpdatePreferences = (patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      savePreferences(next);
      return next;
    });
  };

  const handleResetPreferences = () => {
    const defaults = { ...DEFAULT_PREFERENCES };
    setPreferences(defaults);
    savePreferences(defaults);
    handleChangeTheme('system');
  };

  // Auth & Cloud Sync state
  const [user, setUser] = useState<User | null>(null);
  const [workspaceInfo, setWorkspaceInfo] = useState<FamilyWorkspaceInfo | null>(null);
  const familyId = workspaceInfo?.familyId ?? null;
  const [isLoadingSampleFamily, setIsLoadingSampleFamily] = useState<boolean>(false);
  const [hasGoogleToken, setHasGoogleToken] = useState<boolean>(false);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string>('');

  // Family workspace data
  const [members, setMembers] = useState<FamilyPerson[]>(() => getStoredMembers(SEED_MEMBERS));
  const [previewMemberName, setPreviewMemberName] = useState(
    () => getStoredMembers(SEED_MEMBERS)[0]?.name || 'Elena',
  );
  const [events, setEvents] = useState<FamilyEvent[]>(SEED_EVENTS);
  const [scrapbooks, setScrapbooks] = useState<ScrapbookAlbum[]>(SEED_SCRAPBOOKS);
  const [messages, setMessages] = useState<FamilyMessage[]>(SEED_MESSAGES);
  const [bills, setBills] = useState<FamilyBill[]>(SEED_BILLS);
  const [medicalRecords, setMedicalRecords] = useState<MedicalRecord[]>(SEED_MEDICAL);

  const handleAddMember = (input: Omit<FamilyPerson, 'id'>) => {
    const created: FamilyPerson = {
      ...input,
      id: makeId('mem'),
      authorId: user?.uid || 'demo-owner',
    };
    setMembers((prev) => {
      const next = [...prev, created];
      saveMembers(next);
      return next;
    });
    if (user && familyId) {
      void saveFamilyProfile(familyId, user.uid, created);
    }
  };

  const handleEditMember = (updated: FamilyPerson) => {
    const existing = members.find((m) => m.id === updated.id);
    setMembers((prev) => {
      const next = prev.map((m) => (m.id === updated.id ? updated : m));
      saveMembers(next);
      return next;
    });
    if (user && familyId) {
      void updateFamilyProfile(familyId, updated);
    }
    if (existing && existing.name !== updated.name) {
      const oldName = existing.name;
      const newName = updated.name;
      setPreviewMemberName((prevName) => (prevName === oldName ? newName : prevName));
      setEvents((prev) =>
        prev.map((ev) =>
          ev.memberNames.includes(oldName)
            ? {
                ...ev,
                memberNames: ev.memberNames.map((n) => (n === oldName ? newName : n)),
              }
            : ev,
        ),
      );
      setMedicalRecords((prev) =>
        prev.map((rec) =>
          rec.memberName === oldName
            ? {
                ...rec,
                memberName: newName,
                memberGroup: updated.role === 'Child' ? 'child' : 'parent',
              }
            : rec,
        ),
      );
      setMessages((prev) =>
        prev.map((msg) =>
          msg.authorName === oldName ? { ...msg, authorName: newName } : msg,
        ),
      );
    } else if (existing && existing.role !== updated.role) {
      setMedicalRecords((prev) =>
        prev.map((rec) =>
          rec.memberName === updated.name
            ? { ...rec, memberGroup: updated.role === 'Child' ? 'child' : 'parent' }
            : rec,
        ),
      );
    }
  };

  const handleDeleteMember = (memberId: string) => {
    if (members.length <= 1) return;
    const target = members.find((m) => m.id === memberId);
    const remaining = members.filter((m) => m.id !== memberId);
    setMembers(remaining);
    saveMembers(remaining);
    if (target && previewMemberName === target.name) {
      setPreviewMemberName(remaining[0]?.name || 'Family');
    }
    if (user && familyId) {
      void removeFamilyProfile(familyId, memberId);
    }
  };

  // Google Calendar Sync confirmation & feedback
  const [isSyncingGoogle, setIsSyncingGoogle] = useState(false);
  const [googleSyncStatus, setGoogleSyncStatus] = useState('');
  const [pendingGooglePushEvent, setPendingGooglePushEvent] = useState<FamilyEvent | null>(null);
  const autoSyncedWorkspaceRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = initAuth((authUser, token) => {
      setUser(authUser);
      setHasGoogleToken(Boolean(token));
      if (!authUser) {
        setWorkspaceInfo(null);
        autoSyncedWorkspaceRef.current = null;
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!user) return;
    let active = true;
    ensureFamilyWorkspace(user)
      .then((info) => {
        if (active) setWorkspaceInfo(info);
      })
      .catch((err) => {
        setAuthNotice(err instanceof Error ? err.message : 'Unable to load family workspace.');
      });
    return () => {
      active = false;
    };
  }, [user]);

  useEffect(() => {
    if (!user || !familyId) return;
    const unsubEvents = subscribeFamilyEvents(familyId, (cloudEvents) => {
      setEvents(cloudEvents);
    });
    const unsubScrapbooks = subscribeScrapbooks(familyId, (cloudAlbums) => {
      setScrapbooks(cloudAlbums);
    });
    const unsubMessages = subscribeFamilyMessages(familyId, (cloudMsgs) => {
      setMessages(cloudMsgs);
    });
    const unsubBills = subscribeFamilyBills(familyId, (cloudBills) => {
      setBills(cloudBills);
    });
    const unsubMedical = subscribeMedicalRecords(familyId, (cloudMed) => {
      setMedicalRecords(cloudMed);
    });
    const unsubProfiles = subscribeFamilyProfiles(familyId, (cloudProfiles) => {
      if (cloudProfiles.length > 0) {
        setMembers(cloudProfiles);
        saveMembers(cloudProfiles);
      }
    });
    return () => {
      unsubEvents();
      unsubScrapbooks();
      unsubMessages();
      unsubBills();
      unsubMedical();
      unsubProfiles();
    };
  }, [user, familyId]);

  const currentMemberName = user?.displayName?.split(' ')[0] || previewMemberName;

  const unifiedReminders = useMemo(
    () =>
      getUnifiedReminders(events, bills, medicalRecords, new Date().toISOString(), {
        includeEvents: preferences.notifyEventAlerts,
        includeBills: preferences.notifyBillDueAlerts,
        includeMedical: preferences.notifyMedicalFollowUps,
      }),
    [
      events,
      bills,
      medicalRecords,
      preferences.notifyEventAlerts,
      preferences.notifyBillDueAlerts,
      preferences.notifyMedicalFollowUps,
    ],
  );

  const handleGoogleSignIn = async () => {
    setIsLoggingIn(true);
    setAuthNotice('');
    try {
      const res = await googleSignIn();
      setUser(res.user);
      setHasGoogleToken(Boolean(res.accessToken));
    } catch (err) {
      setAuthNotice(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    setUser(null);
    setWorkspaceInfo(null);
    setHasGoogleToken(false);
    setGoogleSyncStatus('');
    autoSyncedWorkspaceRef.current = null;
    setEvents(SEED_EVENTS);
    setScrapbooks(SEED_SCRAPBOOKS);
    setMessages(SEED_MESSAGES);
    setBills(SEED_BILLS);
    setMedicalRecords(SEED_MEDICAL);
  };

  const handleJoinFamilyByInviteCode = async (code: string) => {
    if (!user) throw new Error('Sign in with Google before joining a household.');
    const joined = await joinFamilyByInviteCode(user, code);
    setWorkspaceInfo(joined);
  };

  const handleRegenerateInviteCode = async () => {
    if (!user || !workspaceInfo) return;
    const updated = await regenerateFamilyInviteCode(workspaceInfo, user);
    setWorkspaceInfo(updated);
  };

  const handleLoadSampleFamily = async () => {
    if (!user || !familyId || isLoadingSampleFamily) return;
    setIsLoadingSampleFamily(true);
    try {
      for (const m of SEED_MEMBERS) await saveFamilyProfile(familyId, user.uid, m);
      for (const ev of SEED_EVENTS) await saveFamilyEvent(familyId, user.uid, ev);
      for (const alb of SEED_SCRAPBOOKS) {
        await saveScrapbookAlbum(familyId, user.uid, alb);
        for (const it of alb.items) await addScrapbookMediaItem(familyId, alb.id, user.uid, it);
      }
      for (const msg of SEED_MESSAGES) await sendFamilyMessage(familyId, user.uid, msg);
      for (const b of SEED_BILLS) await saveFamilyBill(familyId, user.uid, b);
      for (const rec of SEED_MEDICAL) await saveMedicalRecord(familyId, user.uid, rec);
    } finally {
      setIsLoadingSampleFamily(false);
    }
  };

  // --- Calendar Handlers ---
  const handleAddEvent = async (input: Omit<FamilyEvent, 'id' | 'authorId'>) => {
    const newEvent: FamilyEvent = {
      ...input,
      id: makeId('ev'),
      authorId: user?.uid || 'demo-owner',
    };
    setEvents((prev) => [...prev, newEvent]);
    if (user && familyId) {
      await saveFamilyEvent(familyId, user.uid, newEvent);
    }
  };

  const handleAddRecurringEvents = async (inputs: Omit<FamilyEvent, 'id' | 'authorId'>[]) => {
    const created: FamilyEvent[] = inputs.map((input) => ({
      ...input,
      id: makeId('ev'),
      authorId: user?.uid || 'demo-owner',
    }));
    setEvents((prev) => [...prev, ...created]);
    if (user && familyId) {
      for (const ev of created) {
        await saveFamilyEvent(familyId, user.uid, ev);
      }
    }
  };
      ...input,
      id: makeId('ev'),
      authorId: user?.uid || 'demo-owner',
    };
    setEvents((prev) => [...prev, newEvent]);
    setSelectedDate(newEvent.startIso.slice(0, 10));
    if (user && familyId) {
      await saveFamilyEvent(familyId, user.uid, newEvent);
    }
  };

  const handleEditEvent = async (updated: FamilyEvent) => {
    setEvents((prev) => prev.map((ev) => (ev.id === updated.id ? updated : ev)));
    setSelectedDate(updated.startIso.slice(0, 10));
    if (user && familyId) {
      await updateFamilyEventDetails(familyId, updated);
    }
  };

  const handleMarkEventCompleted = async (ev: FamilyEvent) => {
    setEvents((prev) =>
      prev.map((item) => (item.id === ev.id ? { ...item, status: 'completed' } : item)),
    );
    if (user && familyId) {
      await updateFamilyEventFields(familyId, ev.id, { status: 'completed' });
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setEvents((prev) => prev.filter((item) => item.id !== eventId));
    if (user && familyId) {
      await removeFamilyEvent(familyId, eventId);
    }
  };

  const handleCreateScrapbookFromEvent = async (ev: FamilyEvent) => {
    const existing = scrapbooks.find((a) => a.eventId === ev.id);
    if (existing) {
      setActiveAlbumId(existing.id);
      setActiveSection('scrapbooks');
      return;
    }
    const newAlbum: ScrapbookAlbum = {
      id: makeId('alb'),
      title: ev.title,
      eventDate: ev.startIso.slice(0, 10),
      location: 'Family Activity',
      coverUrl: '/src/assets/images/scrapbook_sunday_baking_1796535761612.jpg',
      summary: ev.description || `Photos and memories from ${ev.title}.`,
      eventId: ev.id,
      authorId: user?.uid || 'demo-owner',
      items: [],
    };
    setScrapbooks((prev) => [newAlbum, ...prev]);
    setActiveAlbumId(newAlbum.id);
    setActiveSection('scrapbooks');
    if (user && familyId) {
      await saveScrapbookAlbum(familyId, user.uid, newAlbum);
    }
  };

  const handleGoogleSyncPull = useCallback(async () => {
    let token = getAccessToken();
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setHasGoogleToken(Boolean(token));
      } catch {
        setGoogleSyncStatus('Sign in with Google to import calendar events.');
        return;
      }
    }
    if (!token) {
      setGoogleSyncStatus('Google Calendar permission token not available.');
      return;
    }
    setIsSyncingGoogle(true);
    setGoogleSyncStatus('');
    try {
      const todayKey = getTodayDateKey();
      const startKey = addDateCadence(todayKey, 'weekly', -2);
      const endKey = addDateCadence(todayKey, 'monthly', 2);
      const now = new Date(`${startKey}T00:00:00Z`);
      const end = new Date(`${endKey}T23:59:59Z`);
      const rawItems = await fetchGoogleCalendarEvents(
        token,
        now.toISOString(),
        end.toISOString(),
      );
      let importedCount = 0;
      const existingGoogleIds = new Set(events.map((e) => e.googleEventId).filter(Boolean));
      const newImports: FamilyEvent[] = [];
      for (const item of rawItems) {
        if (!item.id || existingGoogleIds.has(item.id)) continue;
        const startRaw = item.start?.dateTime || item.start?.date || todayKey;
        const endRaw = item.end?.dateTime || item.end?.date || startRaw;
        newImports.push({
          id: makeId('gcal'),
          title: (item.summary || 'Google Calendar Event').slice(0, 120),
          description: (item.description || '').slice(0, 600),
          startIso: startRaw.slice(0, 16),
          endIso: endRaw.slice(0, 16),
          allDay: Boolean(item.start?.date && !item.start?.dateTime),
          category: 'family',
          memberNames: [currentMemberName],
          reminderMinutes: 30,
          status: 'upcoming',
          googleEventId: item.id,
          authorId: user?.uid || 'demo-owner',
        });
        importedCount += 1;
      }
      if (newImports.length > 0) {
        setEvents((prev) => [...prev, ...newImports]);
        if (user && familyId) {
          for (const imp of newImports) {
            await saveFamilyEvent(familyId, user.uid, imp);
          }
        }
      }
      setGoogleSyncStatus(
        importedCount > 0
          ? `Imported ${importedCount} Google Calendar event(s).`
          : 'Google Calendar is already up to date.',
      );
    } catch (err) {
      setGoogleSyncStatus(err instanceof Error ? err.message : 'Google Calendar sync failed.');
    } finally {
      setIsSyncingGoogle(false);
    }
  }, [currentMemberName, events, familyId, user]);

  useEffect(() => {
    if (
      preferences.autoSyncGoogleCalendar &&
      user &&
      familyId &&
      hasGoogleToken &&
      autoSyncedWorkspaceRef.current !== familyId
    ) {
      autoSyncedWorkspaceRef.current = familyId;
      void handleGoogleSyncPull();
    }
  }, [preferences.autoSyncGoogleCalendar, user, familyId, hasGoogleToken, handleGoogleSyncPull]);

  const confirmPushToGoogleCalendar = async () => {
    const targetEvent = pendingGooglePushEvent;
    setPendingGooglePushEvent(null);
    if (!targetEvent) return;

    let token = getAccessToken();
    if (!token) {
      try {
        const res = await googleSignIn();
        token = res.accessToken;
        setHasGoogleToken(Boolean(token));
      } catch {
        setGoogleSyncStatus('Google sign-in required before pushing events.');
        return;
      }
    }
    if (!token) {
      setGoogleSyncStatus('Google Calendar access token missing.');
      return;
    }

    setIsSyncingGoogle(true);
    try {
      const createdGoogleId = await pushEventToGoogleCalendar(token, targetEvent);
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === targetEvent.id ? { ...ev, googleEventId: createdGoogleId } : ev,
        ),
      );
      if (user && familyId) {
        await updateFamilyEventFields(familyId, targetEvent.id, {
          googleEventId: createdGoogleId,
        });
      }
      setGoogleSyncStatus(`Pushed "${targetEvent.title}" to Google Calendar.`);
    } catch (err) {
      setGoogleSyncStatus(err instanceof Error ? err.message : 'Failed to push event.');
    } finally {
      setIsSyncingGoogle(false);
    }
  };

  // --- Scrapbook Handlers ---
  const handleCreateAlbum = async (
    input: Omit<ScrapbookAlbum, 'id' | 'authorId' | 'items'>,
  ) => {
    const newAlbum: ScrapbookAlbum = {
      ...input,
      id: makeId('alb'),
      authorId: user?.uid || 'demo-owner',
      items: [],
    };
    setScrapbooks((prev) => [newAlbum, ...prev]);
    setActiveAlbumId(newAlbum.id);
    if (user && familyId) {
      await saveScrapbookAlbum(familyId, user.uid, newAlbum);
    }
  };

  const handleAddMediaItem = async (
    albumId: string,
    input: Omit<ScrapbookItem, 'id' | 'authorId'>,
    file?: File | null,
  ) => {
    const itemId = makeId('item');
    let finalUrl = input.url;
    if (file && user && familyId) {
      try {
        finalUrl = await uploadScrapbookMediaFile(familyId, albumId, itemId, file);
      } catch {
        // Fall back cleanly if Cloud Storage upload fails or is not enabled on project
        finalUrl = input.url;
      }
    }
    const newItem: ScrapbookItem = {
      ...input,
      url: finalUrl,
      id: itemId,
      authorId: user?.uid || 'demo-owner',
    };
    setScrapbooks((prev) =>
      prev.map((alb) =>
        alb.id === albumId
          ? {
              ...alb,
              coverUrl:
                alb.items.length === 0 && input.mediaType === 'photo' ? finalUrl : alb.coverUrl,
              items: [newItem, ...alb.items],
            }
          : alb,
      ),
    );
    if (user && familyId) {
      await addScrapbookMediaItem(familyId, albumId, user.uid, newItem);
    }
  };

  // --- Messaging Handlers ---
  const handleSendMessage = async (
    input: Omit<FamilyMessage, 'id' | 'authorId' | 'createdAtIso'>,
  ) => {
    const newMsg: FamilyMessage = {
      ...input,
      id: makeId('msg'),
      authorId: user?.uid || 'demo-owner',
      createdAtIso: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, newMsg]);
    if (user && familyId) {
      await sendFamilyMessage(familyId, user.uid, newMsg);
    }
  };

  // --- Bills Handlers ---
  const handleAddBill = async (input: Omit<FamilyBill, 'id' | 'authorId'>) => {
    const newBill: FamilyBill = {
      ...input,
      id: makeId('bill'),
      authorId: user?.uid || 'demo-owner',
    };
    setBills((prev) => [...prev, newBill]);
    if (user && familyId) {
      await saveFamilyBill(familyId, user.uid, newBill);
    }
  };

  const handleMarkBillPaid = async (billId: string) => {
    setBills((prev) =>
      prev.map((b) => (b.id === billId ? { ...b, status: 'paid' } : b)),
    );
    if (user && familyId) {
      await markFamilyBillPaid(familyId, billId);
    }
  };

  const handleEditBill = async (updatedBill: FamilyBill) => {
    setBills((prev) => prev.map((b) => (b.id === updatedBill.id ? updatedBill : b)));
    if (user && familyId) {
      await updateFamilyBillDetails(familyId, updatedBill);
    }
  };

  const handleDeleteBill = async (billId: string) => {
    setBills((prev) => prev.filter((b) => b.id !== billId));
    if (user && familyId) {
      await removeFamilyBill(familyId, billId);
    }
  };

  // --- Medical Handlers ---
  const handleAddMedicalRecord = async (input: Omit<MedicalRecord, 'id' | 'authorId'>) => {
    const newRec: MedicalRecord = {
      ...input,
      id: makeId('med'),
      authorId: user?.uid || 'demo-owner',
    };
    setMedicalRecords((prev) => [newRec, ...prev]);
    if (user && familyId) {
      await saveMedicalRecord(familyId, user.uid, newRec);
    }
  };

  const handleReplaceMedicalRecords = async (updatedRecords: MedicalRecord[]) => {
    setMedicalRecords(updatedRecords);
    if (user && familyId) {
      for (const rec of updatedRecords) {
        await saveMedicalRecord(familyId, user.uid, rec);
      }
    }
  };

  const handleCompleteMedicalRecord = async (recordId: string) => {
    setMedicalRecords((prev) =>
      prev.map((r) => (r.id === recordId ? { ...r, status: 'completed' } : r)),
    );
    if (user && familyId) {
      await updateMedicalRecordStatus(familyId, recordId, 'completed');
    }
  };

  const handleEditMedicalRecord = async (updatedRecord: MedicalRecord) => {
    setMedicalRecords((prev) =>
      prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r)),
    );
    if (user && familyId) {
      await updateMedicalRecordDetails(familyId, updatedRecord);
    }
  };

  const handleDeleteMedicalRecord = async (recordId: string) => {
    setMedicalRecords((prev) => prev.filter((r) => r.id !== recordId));
    if (user && familyId) {
      await removeMedicalRecord(familyId, recordId);
    }
  };

  const handleOpenMessageAttachment = (label: string) => {
    if (label.startsWith('Event: ')) {
      const evTitle = label.slice('Event: '.length).split(' (')[0].trim();
      const match = events.find((ev) => ev.title === evTitle);
      if (match) setSelectedDate(match.startIso.slice(0, 10));
      setActiveSection('calendar');
    } else if (label.startsWith('Bill: ')) {
      setActiveSection('bills');
    } else if (label.startsWith('Album: ')) {
      const albTitle = label.slice('Album: '.length).trim();
      const match = scrapbooks.find((alb) => alb.title === albTitle);
      if (match) setActiveAlbumId(match.id);
      setActiveSection('scrapbooks');
    }
  };

  const handleSelectReminder = (rem: {
    id: string;
    source: 'event' | 'bill' | 'medical';
    targetSection: AppSection;
  }) => {
    setActiveSection(rem.targetSection);
    if (rem.source === 'event') {
      const evId = rem.id.replace(/^rem-ev-/, '');
      const found = events.find((e) => e.id === evId);
      if (found) {
        setSelectedDate(found.startIso.slice(0, 10));
      }
    }
  };

  const heading = SECTION_HEADINGS[activeSection];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row pb-20 lg:pb-0 transition-colors">
      {/* Desktop Sidebar (260px) */}
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 p-5 justify-between sticky top-0 h-screen">
        <div className="space-y-5 min-h-0 flex flex-col">
          <div>
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveSection('calendar');
              }}
              className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap"
            >
              ConvoCalendar
            </a>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {preferences.householdName || 'Garcia-Lin Household'}
            </p>
          </div>

          <nav aria-label="Primary sections" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[42px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-teal-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Unified Reminders Feed */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3 min-h-0 flex-1 flex flex-col">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                <span>Family Reminders</span>
              </h2>
              <span className="text-xs font-mono-nums text-slate-400 dark:text-slate-500">
                {unifiedReminders.length}
              </span>
            </div>
            <ul className="space-y-2 overflow-y-auto pr-1 flex-1">
              {unifiedReminders.map((rem) => (
                <li key={rem.id}>
                  <button
                    type="button"
                    onClick={() => handleSelectReminder(rem)}
                    className="w-full text-left p-2.5 rounded-lg border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors space-y-0.5 cursor-pointer"
                  >
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {rem.title}
                    </p>
                    <p
                      className={`text-[11px] font-mono-nums ${
                        rem.urgency === 'overdue'
                          ? 'text-rose-700 dark:text-rose-400 font-medium'
                          : rem.urgency === 'soon'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {rem.dueLabel}
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2 text-xs text-slate-500 dark:text-slate-400">
          <div className="space-y-1">
            <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-medium">
              <Shield className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
              <span>{user ? 'Cloud Sync Active' : 'Local Family Workspace'}</span>
            </div>
            <p className="leading-relaxed">
              {user
                ? `Signed in as ${user.email}`
                : 'Sign in with Google to sync across devices & Google Calendar.'}
            </p>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Top Bar (3 zones max) */}
        <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <span className="lg:hidden font-display text-base font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0">
              ConvoCalendar
            </span>
            <span className="lg:hidden text-slate-300 dark:text-slate-600 shrink-0" aria-hidden="true">
              /
            </span>
            <h1 className="text-sm sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate">
              {heading.title}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user ? (
              <div className="flex items-center gap-3">
                <span className="hidden sm:inline text-xs font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : (
              <>
                <div className="hidden sm:block">
                  <GoogleSignInButton
                    onClick={handleGoogleSignIn}
                    disabled={isLoggingIn}
                    label={isLoggingIn ? 'Connecting...' : 'Sign in with Google'}
                  />
                </div>
                <div className="sm:hidden">
                  <GoogleSignInButton
                    onClick={handleGoogleSignIn}
                    disabled={isLoggingIn}
                    label={isLoggingIn ? '...' : 'Sign in'}
                  />
                </div>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <p className="text-sm text-slate-600 dark:text-slate-400">{heading.subtitle}</p>
            <div className="flex flex-wrap items-center gap-2">
              {user &&
              familyId &&
              events.length === 0 &&
              bills.length === 0 &&
              medicalRecords.length === 0 &&
              scrapbooks.length === 0 ? (
                <button
                  type="button"
                  disabled={isLoadingSampleFamily}
                  onClick={() => void handleLoadSampleFamily()}
                  className="px-3 py-1.5 rounded-lg border border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/60 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
                >
                  {isLoadingSampleFamily ? 'Loading sample...' : 'Load Sample Family'}
                </button>
              ) : null}
              {authNotice ? (
                <p className="text-xs text-rose-700 dark:text-rose-400">{authNotice}</p>
              ) : null}
            </div>
          </div>

          {activeSection === 'calendar' ? (
            <CalendarView
              events={events}
              members={members}
              selectedDate={selectedDate}
              todayDateKey={getTodayDateKey()}
              onSelectDate={setSelectedDate}
              onAddEvent={handleAddEvent}
              onAddRecurringEvents={handleAddRecurringEvents}
              onEditEvent={handleEditEvent}
              onMarkCompleted={handleMarkEventCompleted}
              onDeleteEvent={handleDeleteEvent}
              onCreateScrapbookFromEvent={handleCreateScrapbookFromEvent}
              onRequestGoogleSyncPull={handleGoogleSyncPull}
              onRequestGoogleSyncPush={(ev) => setPendingGooglePushEvent(ev)}
              hasGoogleToken={hasGoogleToken}
              isSyncingGoogle={isSyncingGoogle}
              googleSyncStatus={googleSyncStatus}
              weekStartsOn={preferences.weekStartsOn}
              timeFormat={preferences.timeFormat}
              defaultReminderMinutes={preferences.defaultReminderMinutes}
            />
          ) : null}

          {activeSection === 'scrapbooks' ? (
            <ScrapbookView
              albums={scrapbooks}
              activeAlbumId={activeAlbumId}
              onSelectAlbum={setActiveAlbumId}
              onCreateAlbum={handleCreateAlbum}
              onAddMediaItem={handleAddMediaItem}
              currentMemberName={currentMemberName}
            />
          ) : null}

          {activeSection === 'messages' ? (
            <MessagesView
              messages={messages}
              members={members}
              currentMemberName={currentMemberName}
              onChangeCurrentMember={user ? undefined : setPreviewMemberName}
              events={events}
              bills={bills}
              albums={scrapbooks}
              onSendMessage={handleSendMessage}
              onOpenAttachment={handleOpenMessageAttachment}
              timeFormat={preferences.timeFormat}
            />
          ) : null}

          {activeSection === 'bills' ? (
            <BillsView
              bills={bills}
              onAddBill={handleAddBill}
              onMarkPaid={handleMarkBillPaid}
              onEditBill={handleEditBill}
              onDeleteBill={handleDeleteBill}
              defaultReminderDaysBefore={preferences.billReminderDaysBefore}
            />
          ) : null}

          {activeSection === 'medical' ? (
            <MedicalView
              records={medicalRecords}
              members={members}
              onAddRecord={handleAddMedicalRecord}
              onReplaceRecords={handleReplaceMedicalRecords}
              onUpdateRecordStatus={handleCompleteMedicalRecord}
              onEditRecord={handleEditMedicalRecord}
              onDeleteRecord={handleDeleteMedicalRecord}
              defaultEncryptOnSave={preferences.autoEncryptMedicalRecords}
            />
          ) : null}

          {activeSection === 'settings' ? (
            <SettingsView
              themePreference={themePreference}
              effectiveTheme={effectiveTheme}
              systemPrefersDark={systemPrefersDark}
              onChangeTheme={handleChangeTheme}
              preferences={preferences}
              onUpdatePreferences={handleUpdatePreferences}
              onResetPreferences={handleResetPreferences}
              members={members}
              currentMemberName={currentMemberName}
              onChangeCurrentMember={user ? undefined : setPreviewMemberName}
              onAddMember={handleAddMember}
              onEditMember={handleEditMember}
              onDeleteMember={handleDeleteMember}
              user={user}
              hasGoogleToken={hasGoogleToken}
              isSyncingGoogle={isSyncingGoogle}
              googleSyncStatus={googleSyncStatus}
              onGoogleSignIn={handleGoogleSignIn}
              onSignOut={handleSignOut}
              onRequestGoogleSyncPull={handleGoogleSyncPull}
              workspaceInfo={workspaceInfo}
              onJoinFamilyByInviteCode={handleJoinFamilyByInviteCode}
              onRegenerateInviteCode={handleRegenerateInviteCode}
            />
          ) : null}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (<= 15% viewport height, 44px+ hit targets) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-6 h-16"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={`mob-${item.id}`}
              type="button"
              onClick={() => setActiveSection(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'text-teal-700 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Explicit Confirmation Dialog for Google Calendar Write Mutation */}
      <ConfirmDialog
        open={Boolean(pendingGooglePushEvent)}
        title="Add event to your Google Calendar?"
        description={
          pendingGooglePushEvent
            ? `This will create "${pendingGooglePushEvent.title}" on ${pendingGooglePushEvent.startIso.slice(0, 10)} in your primary Google Calendar with a ${pendingGooglePushEvent.reminderMinutes}-minute reminder.`
            : ''
        }
        confirmLabel="Sync to Google Calendar"
        onConfirm={confirmPushToGoogleCalendar}
        onCancel={() => setPendingGooglePushEvent(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ConvoCalendarApp />
    </ErrorBoundary>
  );
}
