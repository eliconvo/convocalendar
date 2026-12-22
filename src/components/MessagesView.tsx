import React, { useMemo, useState } from 'react';
import { Hash, Paperclip, Search, Send } from 'lucide-react';
import {
  ChatChannel,
  FamilyBill,
  FamilyEvent,
  FamilyMessage,
  FamilyPerson,
  ScrapbookAlbum,
} from '../types/family';
import { formatTimeLabel, TimeFormatPreference } from '../utils/preferences';

interface MessagesViewProps {
  messages: FamilyMessage[];
  members: FamilyPerson[];
  currentMemberName: string;
  onChangeCurrentMember?: (name: string) => void;
  events: FamilyEvent[];
  bills: FamilyBill[];
  albums: ScrapbookAlbum[];
  onSendMessage: (msg: Omit<FamilyMessage, 'id' | 'authorId' | 'createdAtIso'>) => void;
  onOpenAttachment?: (attachmentLabel: string) => void;
  timeFormat?: TimeFormatPreference;
}

const CHANNELS: { id: ChatChannel; label: string; subtitle: string }[] = [
  { id: 'general', label: 'general', subtitle: 'Daily family updates & check-ins' },
  { id: 'weekends', label: 'weekends', subtitle: 'Trips, recitals & holiday planning' },
  { id: 'errands', label: 'errands', subtitle: 'Groceries, pickups & quick favors' },
];

export const MessagesView: React.FC<MessagesViewProps> = ({
  messages,
  members,
  currentMemberName,
  onChangeCurrentMember,
  events,
  bills,
  albums,
  onSendMessage,
  onOpenAttachment,
  timeFormat = '24h',
}) => {
  const [activeChannel, setActiveChannel] = useState<ChatChannel>('general');
  const [searchQuery, setSearchQuery] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [attachmentLabel, setAttachmentLabel] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const memberColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of members) {
      map.set(m.name, m.colorHex);
    }
    return map;
  }, [members]);

  const channelMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((m) => {
      if (m.channel !== activeChannel) return false;
      if (!q) return true;
      return (
        m.body.toLowerCase().includes(q) ||
        m.authorName.toLowerCase().includes(q) ||
        m.attachmentLabel.toLowerCase().includes(q)
      );
    });
  }, [messages, activeChannel, searchQuery]);

  const attachmentOptions = useMemo(() => {
    const opts: string[] = [];
    for (const ev of events.slice(0, 15)) opts.push(`Event · ${ev.title}`);
    for (const b of bills.slice(0, 10)) opts.push(`Bill · ${b.title}`);
    for (const a of albums.slice(0, 10)) opts.push(`Album · ${a.title}`);
    return opts;
  }, [events, bills, albums]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftBody.trim()) {
      setFormError('Write a message before sending.');
      return;
    }
    onSendMessage({
      channel: activeChannel,
      body: draftBody.trim(),
      authorName: currentMemberName,
      attachmentLabel,
    });
    setDraftBody('');
    setAttachmentLabel('');
    setFormError(null);
  };

  const activeChannelMeta = CHANNELS.find((c) => c.id === activeChannel) ?? CHANNELS[0];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Channels Sidebar */}
      <aside className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Family Channels
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Real-time notes synced with events, bills, and albums.
          </p>
        </div>

        <div className="space-y-1" role="tablist" aria-label="Chat channels">
          {CHANNELS.map((ch) => {
            const count = messages.filter((m) => m.channel === ch.id).length;
            const active = activeChannel === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveChannel(ch.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 min-h-[44px] rounded-lg text-left transition-colors cursor-pointer ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-300 font-medium'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <span className="inline-flex items-center gap-2 text-sm">
                  <Hash className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                  <span>{ch.label}</span>
                </span>
                <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400">
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {onChangeCurrentMember ? (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-2">
            <label
              htmlFor="chat-sender-select"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Posting as
            </label>
            <select
              id="chat-sender-select"
              value={currentMemberName}
              onChange={(e) => onChangeCurrentMember(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-950"
            >
              {members.map((m) => (
                <option key={m.id} value={m.name}>
                  {m.name} ({m.role})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </aside>

      {/* Active Channel Feed & Composer */}
      <section className="lg:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl flex flex-col min-h-[520px]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
              <Hash className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              <span>{activeChannelMeta.label}</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {activeChannelMeta.subtitle}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative w-44 sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label={`Search messages in ${activeChannelMeta.label}`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={`Search #${activeChannelMeta.label}...`}
                className="w-full pl-8 pr-2.5 py-1.5 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
            <span className="text-xs font-mono-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {channelMessages.length} messages
            </span>
          </div>
        </div>

        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[440px]">
          {channelMessages.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {searchQuery.trim()
                  ? `No messages matching "${searchQuery.trim()}" in #${activeChannelMeta.label}.`
                  : `No messages in #${activeChannelMeta.label} yet.`}
              </p>
              <p className="text-xs text-slate-400 dark:text-slate-500">
                Start the thread or attach an upcoming event or bill below.
              </p>
            </div>
          ) : (
            channelMessages.map((msg) => {
              const isSelf = msg.authorName === currentMemberName;
              const timeStr = formatTimeLabel(msg.createdAtIso.slice(11, 16), timeFormat);
              const senderColor = memberColorMap.get(msg.authorName) || '#0F766E';
              return (
                <article
                  key={msg.id}
                  className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                      <span
                        aria-hidden="true"
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: senderColor }}
                      />
                      {msg.authorName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-nums">{timeStr}</span>
                  </div>
                  <div
                    className={`max-w-xl rounded-xl px-4 py-2.5 text-sm leading-relaxed border ${
                      isSelf
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <p>{msg.body}</p>
                    {msg.attachmentLabel ? (
                      onOpenAttachment ? (
                        <button
                          type="button"
                          onClick={() => onOpenAttachment(msg.attachmentLabel)}
                          className={`mt-2 pt-2 border-t text-xs flex items-center gap-1.5 w-full text-left underline-offset-2 hover:underline cursor-pointer ${
                            isSelf
                              ? 'border-teal-600 text-teal-100'
                              : 'border-slate-200 dark:border-slate-700 text-teal-800 dark:text-teal-300'
                          }`}
                        >
                          <Paperclip className="w-3 h-3 shrink-0" />
                          <span>{msg.attachmentLabel}</span>
                        </button>
                      ) : (
                        <div
                          className={`mt-2 pt-2 border-t text-xs flex items-center gap-1.5 ${
                            isSelf
                              ? 'border-teal-600 text-teal-100'
                              : 'border-slate-200 dark:border-slate-700 text-teal-800 dark:text-teal-300'
                          }`}
                        >
                          <Paperclip className="w-3 h-3 shrink-0" />
                          <span>{msg.attachmentLabel}</span>
                        </div>
                      )
                    ) : null}
                  </div>
                </article>
              );
            })
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-3"
        >
          {formError ? (
            <p className="text-xs text-rose-700 dark:text-rose-400">{formError}</p>
          ) : null}
          <div className="flex flex-col sm:flex-row gap-2">
            <label htmlFor="chat-attachment-select" className="sr-only">
              Attach planner item
            </label>
            <select
              id="chat-attachment-select"
              value={attachmentLabel}
              onChange={(e) => setAttachmentLabel(e.target.value)}
              className="sm:w-56 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-950"
            >
              <option value="">Attach event, bill, or album...</option>
              {attachmentOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
            <div className="flex-1 flex gap-2">
              <label htmlFor="chat-message-input" className="sr-only">
                Message text
              </label>
              <input
                id="chat-message-input"
                type="text"
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
                placeholder={`Message #${activeChannelMeta.label}...`}
                className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
};
