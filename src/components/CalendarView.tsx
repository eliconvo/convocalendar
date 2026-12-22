import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  List,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { EventCategory, FamilyEvent, FamilyPerson } from '../types/family';
import {
  addDateCadence,
  buildMonthGrid,
  getEventDateSpanKeys,
  getTodayDateKey,
  validateEventInput,
} from '../utils/familyLogic';
import { formatTimeLabel, TimeFormatPreference, WeekStartDay } from '../utils/preferences';

interface CalendarViewProps {
  events: FamilyEvent[];
  members: FamilyPerson[];
  selectedDate: string;
  todayDateKey?: string;
  onSelectDate: (dateKey: string) => void;
  onAddEvent: (event: Omit<FamilyEvent, 'id' | 'authorId'>) => void;
  onAddRecurringEvents?: (events: Omit<FamilyEvent, 'id' | 'authorId'>[]) => void;
  onEditEvent: (event: FamilyEvent) => void;
  onMarkCompleted: (event: FamilyEvent) => void;
  onDeleteEvent: (eventId: string) => void;
  onCreateScrapbookFromEvent: (event: FamilyEvent) => void;
  onRequestGoogleSyncPull: () => void;
  onRequestGoogleSyncPush: (event: FamilyEvent) => void;
  hasGoogleToken: boolean;
  isSyncingGoogle: boolean;
  googleSyncStatus: string;
  weekStartsOn?: WeekStartDay;
  timeFormat?: TimeFormatPreference;
  defaultReminderMinutes?: number;
}

const WEEKDAYS_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const CATEGORY_LABELS: Record<EventCategory, string> = {
  family: 'Family',
  school: 'School',
  vacation: 'Vacation',
  medical: 'Medical',
  bill: 'Bills',
  errand: 'Errands',
};

export const CalendarView: React.FC<CalendarViewProps> = ({
  events,
  members,
  selectedDate,
  todayDateKey = getTodayDateKey(),
  onSelectDate,
  onAddEvent,
  onAddRecurringEvents,
  onEditEvent,
  onMarkCompleted,
  onDeleteEvent,
  onCreateScrapbookFromEvent,
  onRequestGoogleSyncPull,
  onRequestGoogleSyncPush,
  hasGoogleToken,
  isSyncingGoogle,
  googleSyncStatus,
  weekStartsOn = 'sunday',
  timeFormat = '24h',
  defaultReminderMinutes = 60,
}) => {
  const initialDate = useMemo(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    return { year: y || new Date().getFullYear(), month: m ? m - 1 : new Date().getMonth() };
  }, [selectedDate]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month);
  const [memberFilter, setMemberFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'month' | 'agenda'>('month');
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<FamilyEvent | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dateStr, setDateStr] = useState(selectedDate);
  const [endDateStr, setEndDateStr] = useState(selectedDate);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('11:30');
  const [allDay, setAllDay] = useState(false);
  const [category, setCategory] = useState<EventCategory>('family');
  const [recurrence, setRecurrence] = useState<'none' | 'weekly' | 'monthly'>('none');
  const [assignedMembers, setAssignedMembers] = useState<string[]>(() =>
    members.slice(0, 2).map((m) => m.name),
  );
  const [reminderMinutes, setReminderMinutes] = useState(60);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (memberFilter !== 'all' && !members.some((m) => m.name === memberFilter)) {
      setMemberFilter('all');
    }
  }, [members, memberFilter]);

  useEffect(() => {
    const [y, m] = selectedDate.split('-').map(Number);
    if (y && m) {
      setViewYear(y);
      setViewMonth(m - 1);
    }
  }, [selectedDate]);

  useEffect(() => {
    if (!showEventModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowEventModal(false);
        setEditingEvent(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showEventModal]);

  const memberColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.name, m.colorHex);
    }
    return map;
  }, [members]);

  const weekdays = weekStartsOn === 'monday' ? WEEKDAYS_MON : WEEKDAYS_SUN;

  const monthCells = useMemo(
    () => buildMonthGrid(viewYear, viewMonth, weekStartsOn),
    [viewYear, viewMonth, weekStartsOn],
  );

  const monthHeading = useMemo(() => {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(viewYear, viewMonth, 1)));
  }, [viewYear, viewMonth]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (memberFilter !== 'all' && !ev.memberNames.includes(memberFilter)) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.description.toLowerCase().includes(q) ||
        ev.memberNames.some((n) => n.toLowerCase().includes(q)) ||
        CATEGORY_LABELS[ev.category].toLowerCase().includes(q)
      );
    });
  }, [events, memberFilter, searchQuery]);

  const sortedFilteredEvents = useMemo(() => {
    return [...filteredEvents].sort((a, b) => a.startIso.localeCompare(b.startIso));
  }, [filteredEvents]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, FamilyEvent[]>();
    for (const ev of filteredEvents) {
      const spanKeys = getEventDateSpanKeys(ev.startIso, ev.endIso);
      for (const key of spanKeys) {
        const list = map.get(key) ?? [];
        list.push(ev);
        map.set(key, list);
      }
    }
    return map;
  }, [filteredEvents]);

  const selectedDayEvents = useMemo(() => {
    return eventsByDay.get(selectedDate) ?? [];
  }, [eventsByDay, selectedDate]);

  const pastCompletedEvents = useMemo(() => {
    return filteredEvents.filter((ev) => ev.status === 'completed');
  }, [filteredEvents]);

  const shiftMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth + delta, 1));
    setViewYear(next.getUTCFullYear());
    setViewMonth(next.getUTCMonth());
  };

  const toggleAssignedMember = (name: string) => {
    setAssignedMembers((prev) =>
      prev.includes(name) ? prev.filter((m) => m !== name) : [...prev, name],
    );
  };

  const openModalForSelectedDate = () => {
    setEditingEvent(null);
    setTitle('');
    setDescription('');
    setDateStr(selectedDate);
    setEndDateStr(selectedDate);
    setStartTime('10:00');
    setEndTime('11:30');
    setAllDay(false);
    setCategory('family');
    setRecurrence('none');
    setAssignedMembers(members.slice(0, 2).map((m) => m.name));
    setReminderMinutes(defaultReminderMinutes);
    setFormError(null);
    setShowEventModal(true);
  };

  const openModalForEdit = (ev: FamilyEvent) => {
    setEditingEvent(ev);
    setTitle(ev.title);
    setDescription(ev.description);
    setDateStr(ev.startIso.slice(0, 10));
    setEndDateStr(ev.endIso ? ev.endIso.slice(0, 10) : ev.startIso.slice(0, 10));
    setStartTime(ev.startIso.length >= 16 ? ev.startIso.slice(11, 16) : '10:00');
    setEndTime(ev.endIso.length >= 16 ? ev.endIso.slice(11, 16) : '11:30');
    setAllDay(ev.allDay);
    setCategory(ev.category);
    setRecurrence('none');
    setAssignedMembers(
      ev.memberNames.length > 0 ? ev.memberNames : members[0] ? [members[0].name] : [],
    );
    setReminderMinutes(ev.reminderMinutes);
    setFormError(null);
    setShowEventModal(true);
  };

  const handleSubmitEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveEndDate = endDateStr && endDateStr >= dateStr ? endDateStr : dateStr;
    const startIso = allDay ? `${dateStr}T00:00` : `${dateStr}T${startTime}`;
    const endIso = allDay ? `${effectiveEndDate}T23:59` : `${effectiveEndDate}T${endTime}`;
    const err = validateEventInput({
      title,
      description,
      startIso,
      endIso,
      memberNames: assignedMembers,
    });
    if (err) {
      setFormError(err);
      return;
    }

    const fallbackMember = members[0]?.name || 'Family';
    const normalizedMembers = assignedMembers.length > 0 ? assignedMembers : [fallbackMember];
    if (editingEvent) {
      onEditEvent({
        ...editingEvent,
        title: title.trim(),
        description: description.trim(),
        startIso,
        endIso,
        allDay,
        category,
        memberNames: normalizedMembers,
        reminderMinutes,
      });
    } else if (recurrence !== 'none' && onAddRecurringEvents) {
      const count = recurrence === 'weekly' ? 8 : 6;
      const occurrences: Omit<FamilyEvent, 'id' | 'authorId'>[] = [];
      for (let i = 0; i < count; i++) {
        const occStartDay = i === 0 ? dateStr : addDateCadence(dateStr, recurrence, i);
        const occEndDay =
          i === 0 ? effectiveEndDate : addDateCadence(effectiveEndDate, recurrence, i);
        occurrences.push({
          title: title.trim(),
          description: description.trim(),
          startIso: allDay ? `${occStartDay}T00:00` : `${occStartDay}T${startTime}`,
          endIso: allDay ? `${occEndDay}T23:59` : `${occEndDay}T${endTime}`,
          allDay,
          category,
          memberNames: normalizedMembers,
          reminderMinutes,
          status: 'upcoming',
          googleEventId: '',
        });
      }
      onAddRecurringEvents(occurrences);
    } else {
      onAddEvent({
        title: title.trim(),
        description: description.trim(),
        startIso,
        endIso,
        allDay,
        category,
        memberNames: normalizedMembers,
        reminderMinutes,
        status: 'upcoming',
        googleEventId: '',
      });
    }

    setTitle('');
    setDescription('');
    setFormError(null);
    setEditingEvent(null);
    setShowEventModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Toolbar: Member filter + Search + View Switch + Google Calendar Sync + Primary CTA */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Filter events by family member"
          >
            <button
              type="button"
              onClick={() => setMemberFilter('all')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                memberFilter === 'all'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              Everyone
            </button>
            {members.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMemberFilter(m.name)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  memberFilter === m.name
                    ? 'bg-teal-700 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: memberFilter === m.name ? '#ffffff' : m.colorHex,
                  }}
                />
                <span>{m.name}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {googleSyncStatus ? (
              <span className="text-xs text-slate-600 dark:text-slate-400 font-medium">
                {googleSyncStatus}
              </span>
            ) : null}
            <button
              type="button"
              onClick={onRequestGoogleSyncPull}
              disabled={isSyncingGoogle}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGoogle ? 'animate-spin' : ''}`} />
              <span>{hasGoogleToken ? 'Import Google Calendar' : 'Sync Google Calendar'}</span>
            </button>
            <button
              type="button"
              onClick={openModalForSelectedDate}
              className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <CalendarPlus className="w-4 h-4" />
              <span>New Event</span>
            </button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100 dark:border-slate-800 pt-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              aria-label="Search family events"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search events, notes, or member..."
              className="w-full pl-8 pr-3 py-2 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <div
            role="group"
            aria-label="Calendar view mode"
            className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-slate-800 self-start sm:self-auto"
          >
            <button
              type="button"
              onClick={() => setViewMode('month')}
              aria-pressed={viewMode === 'month'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'month'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Month</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('agenda')}
              aria-pressed={viewMode === 'agenda'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                viewMode === 'agenda'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Agenda</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Month Calendar / Agenda + Selected Day Details */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {viewMode === 'month' ? (
          <section
            aria-label="Monthly calendar grid"
            className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5"
          >
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {monthHeading}
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => shiftMonth(-1)}
                  aria-label="Previous month"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const [ty, tm] = todayDateKey.split('-').map(Number);
                    setViewYear(ty || new Date().getFullYear());
                    setViewMonth(tm ? tm - 1 : new Date().getMonth());
                    onSelectDate(todayDateKey);
                  }}
                  className="px-3 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => shiftMonth(1)}
                  aria-label="Next month"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 pb-2 mb-2">
              {weekdays.map((day) => (
                <div
                  key={day}
                  className="text-center text-xs font-medium text-slate-500 dark:text-slate-400 py-1"
                >
                  {day}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {monthCells.map((cell) => {
                const dayEvents = eventsByDay.get(cell.dateKey) ?? [];
                const isSelected = cell.dateKey === selectedDate;
                const isToday = cell.dateKey === todayDateKey;
                return (
                  <button
                    key={cell.dateKey}
                    type="button"
                    onClick={() => onSelectDate(cell.dateKey)}
                    className={`min-h-[76px] sm:min-h-[88px] p-1.5 rounded-lg border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-teal-700 dark:border-teal-500 bg-teal-50/60 dark:bg-teal-950/40'
                        : cell.inCurrentMonth
                          ? 'border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          : 'border-transparent bg-slate-50/50 dark:bg-slate-950/50 text-slate-400 dark:text-slate-600 hover:bg-slate-100/60 dark:hover:bg-slate-900/50'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-mono-nums leading-none px-1.5 py-1 rounded-md ${
                          isToday
                            ? 'bg-teal-700 text-white font-semibold'
                            : cell.inCurrentMonth
                              ? 'text-slate-800 dark:text-slate-200 font-medium'
                              : 'text-slate-400 dark:text-slate-600'
                        }`}
                      >
                        {cell.dayNumber}
                      </span>
                      {dayEvents.length > 0 ? (
                        <span className="text-[11px] font-mono-nums text-slate-500 dark:text-slate-400">
                          {dayEvents.length}
                        </span>
                      ) : null}
                    </div>
                    <div className="space-y-0.5 w-full overflow-hidden mt-1">
                      {dayEvents.slice(0, 2).map((ev) => (
                        <div
                          key={ev.id}
                          className={`text-[11px] leading-tight truncate px-1 py-0.5 rounded ${
                            ev.status === 'completed'
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 line-through'
                              : ev.category === 'medical'
                                ? 'bg-amber-50 dark:bg-amber-950/70 text-amber-900 dark:text-amber-200'
                                : ev.category === 'vacation'
                                  ? 'bg-teal-100/70 dark:bg-teal-950/80 text-teal-900 dark:text-teal-200'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                          }`}
                        >
                          {ev.title}
                        </div>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
        ) : (
          <section
            aria-label="Chronological family agenda"
            className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Household Agenda
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Chronological view of upcoming and completed family activities.
                </p>
              </div>
              <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400">
                {sortedFilteredEvents.length} events
              </span>
            </div>

            {sortedFilteredEvents.length === 0 ? (
              <div className="py-10 text-center space-y-1.5">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  No events match your current filter.
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Clear the search query or create a new family event.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedFilteredEvents.map((ev) => {
                  const datePart = ev.startIso.slice(0, 10);
                  const isActiveDay = datePart === selectedDate;
                  return (
                    <li
                      key={`agenda-${ev.id}`}
                      className={`py-3.5 px-3 -mx-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                        isActiveDay
                          ? 'bg-teal-50/50 dark:bg-teal-950/30'
                          : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectDate(datePart)}
                        className="text-left min-w-0 flex-1 space-y-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono-nums font-semibold text-teal-800 dark:text-teal-300">
                            {datePart}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {ev.allDay
                              ? 'All day'
                              : `${formatTimeLabel(ev.startIso.slice(11, 16), timeFormat)} – ${formatTimeLabel(ev.endIso.slice(11, 16), timeFormat)}`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{CATEGORY_LABELS[ev.category]}</span>
                        </div>
                        <p
                          className={`text-sm font-semibold ${
                            ev.status === 'completed'
                              ? 'text-slate-500 dark:text-slate-400 line-through'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {ev.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          {ev.memberNames.map((name) => (
                            <span key={name} className="inline-flex items-center gap-1">
                              <span
                                aria-hidden="true"
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: memberColorMap.get(name) || '#0F766E' }}
                              />
                              {name}
                            </span>
                          ))}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openModalForEdit(ev)}
                          aria-label={`Edit event ${ev.title}`}
                          className="min-w-[34px] min-h-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {ev.status === 'upcoming' ? (
                          <button
                            type="button"
                            onClick={() => onMarkCompleted(ev)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                            <span>Complete</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onCreateScrapbookFromEvent(ev)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 cursor-pointer"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Scrapbook</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {/* Right Panel: Selected Day Schedule & Completed -> Scrapbook Prompt */}
        <aside className="xl:col-span-4 space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div>
                <p className="text-xs text-slate-500 dark:text-slate-400">Selected day</p>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 font-mono-nums">
                  {selectedDate}
                </h3>
              </div>
              <button
                type="button"
                onClick={openModalForSelectedDate}
                className="text-xs font-medium text-teal-700 dark:text-teal-400 hover:text-teal-900 dark:hover:text-teal-300 px-2.5 py-1.5 rounded-lg hover:bg-teal-50 dark:hover:bg-teal-950/60 transition-colors cursor-pointer"
              >
                + Add for day
              </button>
            </div>

            {selectedDayEvents.length === 0 ? (
              <div className="py-6 text-center space-y-2">
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  No activities scheduled on this date.
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">
                  Add a family outing, school recital, or appointment to sync reminders.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {selectedDayEvents.map((ev) => (
                  <li key={ev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {ev.title}
                        </h4>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {ev.allDay
                            ? 'All day'
                            : `${formatTimeLabel(ev.startIso.slice(11, 16), timeFormat)} – ${formatTimeLabel(ev.endIso.slice(11, 16), timeFormat)}`}
                          {' · '}
                          {CATEGORY_LABELS[ev.category]}
                          {' · '}
                          {ev.memberNames.join(', ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openModalForEdit(ev)}
                          aria-label={`Edit event ${ev.title}`}
                          className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-teal-700 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteEvent(ev.id)}
                          aria-label={`Delete event ${ev.title}`}
                          className="min-w-[32px] min-h-[32px] flex items-center justify-center rounded-md text-slate-400 dark:text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {ev.description ? (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                        {ev.description}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="inline-flex items-center gap-1">
                        <Bell className="w-3 h-3" />
                        {ev.reminderMinutes}m alert
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{ev.status === 'completed' ? 'Completed' : 'Upcoming'}</span>
                      {ev.googleEventId ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-teal-700 dark:text-teal-400 font-medium">
                            Synced to Google
                          </span>
                        </>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {ev.status === 'upcoming' ? (
                        <button
                          type="button"
                          onClick={() => onMarkCompleted(ev)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" />
                          <span>Mark Completed</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onCreateScrapbookFromEvent(ev)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] rounded-md bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors cursor-pointer"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>Create Scrapbook</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRequestGoogleSyncPush(ev)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[32px] rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>Push to Google</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Completed Activities Ready for Scrapbook Memories */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Completed Activities for Scrapbook
            </h3>
            {pastCompletedEvents.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Mark any vacation or weekend activity as completed to turn it into a shared photo &amp; video album.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {pastCompletedEvents.slice(0, 4).map((ev) => (
                  <li key={ev.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {ev.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 font-mono-nums">
                        {ev.startIso.slice(0, 10)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onCreateScrapbookFromEvent(ev)}
                      className="px-3 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-950/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Open Scrapbook
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Create / Edit Event Modal */}
      {showEventModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-event-title"
        >
          <form
            onSubmit={handleSubmitEvent}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3
                id="create-event-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                {editingEvent ? 'Edit Family Event' : 'New Family Event'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setShowEventModal(false);
                  setEditingEvent(null);
                }}
                aria-label="Close event dialog"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError ? (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 text-xs text-rose-800 dark:text-rose-300"
              >
                {formError}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label
                htmlFor="event-title-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Event Title
              </label>
              <input
                id="event-title-input"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Autumn Orchard Trip"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="event-date-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Start Date
                </label>
                <input
                  id="event-date-input"
                  type="date"
                  value={dateStr}
                  onChange={(e) => {
                    const nextStart = e.target.value;
                    setDateStr(nextStart);
                    if (!endDateStr || endDateStr < nextStart) {
                      setEndDateStr(nextStart);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="event-end-date-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  End Date
                </label>
                <input
                  id="event-end-date-input"
                  type="date"
                  value={endDateStr}
                  min={dateStr}
                  onChange={(e) => setEndDateStr(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="event-category-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Category
                </label>
                <select
                  id="event-category-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as EventCategory)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  <option value="family">Family</option>
                  <option value="school">School</option>
                  <option value="vacation">Vacation</option>
                  <option value="medical">Medical</option>
                  <option value="bill">Bill Due</option>
                  <option value="errand">Errand</option>
                </select>
              </div>
            </div>

            {!editingEvent ? (
              <div className="space-y-1.5">
                <label
                  htmlFor="event-repeat-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Repeat Schedule
                </label>
                <select
                  id="event-repeat-select"
                  value={recurrence}
                  onChange={(e) => setRecurrence(e.target.value as 'none' | 'weekly' | 'monthly')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950"
                >
                  <option value="none">Does not repeat</option>
                  <option value="weekly">Weekly (creates 8 occurrences)</option>
                  <option value="monthly">Monthly (creates 6 occurrences)</option>
                </select>
              </div>
            ) : null}

            <div className="flex items-center gap-2">
              <input
                id="event-allday-check"
                type="checkbox"
                checked={allDay}
                onChange={(e) => setAllDay(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 dark:border-slate-700 text-teal-700"
              />
              <label
                htmlFor="event-allday-check"
                className="text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                All-day activity
              </label>
            </div>

            {!allDay ? (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label
                    htmlFor="event-start-time"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Start Time
                  </label>
                  <input
                    id="event-start-time"
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="event-end-time"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    End Time
                  </label>
                  <input
                    id="event-end-time"
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Notify &amp; Assign Family Members
              </span>
              <div className="flex flex-wrap gap-2">
                {members.map((m) => {
                  const selected = assignedMembers.includes(m.name);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => toggleAssignedMember(m.name)}
                      className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        selected
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700'
                      }`}
                    >
                      {m.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="event-reminder-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Reminder Alert
              </label>
              <select
                id="event-reminder-select"
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-slate-100 bg-white dark:bg-slate-950"
              >
                <option value={15}>15 minutes before</option>
                <option value={60}>1 hour before</option>
                <option value={120}>2 hours before</option>
                <option value={1440}>1 day before</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="event-desc-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Notes
              </label>
              <textarea
                id="event-desc-input"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Location, packing list, or pickup details"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowEventModal(false);
                  setEditingEvent(null);
                }}
                className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
              >
                {editingEvent ? 'Update Event' : 'Save Event'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
