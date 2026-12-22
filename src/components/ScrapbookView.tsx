import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  ImagePlus,
  MapPin,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ScrapbookAlbum, ScrapbookItem } from '../types/family';
import { getTodayDateKey } from '../utils/familyLogic';

interface ScrapbookViewProps {
  albums: ScrapbookAlbum[];
  activeAlbumId: string | null;
  onSelectAlbum: (albumId: string | null) => void;
  onCreateAlbum: (album: Omit<ScrapbookAlbum, 'id' | 'authorId' | 'items'>) => void;
  onAddMediaItem: (
    albumId: string,
    item: Omit<ScrapbookItem, 'id' | 'authorId'>,
    file?: File | null,
  ) => Promise<void> | void;
  currentMemberName: string;
}

const DEFAULT_FALLBACK_PHOTO = '/src/assets/images/scrapbook_sunday_baking_1796535761612.jpg';

export const ScrapbookView: React.FC<ScrapbookViewProps> = ({
  albums,
  activeAlbumId,
  onSelectAlbum,
  onCreateAlbum,
  onAddMediaItem,
  currentMemberName,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [showNewAlbumModal, setShowNewAlbumModal] = useState(false);
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumDate, setAlbumDate] = useState(() => getTodayDateKey());
  const [albumLocation, setAlbumLocation] = useState('');
  const [albumSummary, setAlbumSummary] = useState('');
  const [albumError, setAlbumError] = useState<string | null>(null);

  const [mediaType, setMediaType] = useState<'photo' | 'video'>('photo');
  const [mediaUrl, setMediaUrl] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [mediaCaption, setMediaCaption] = useState('');
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);

  const [slideshowIndex, setSlideshowIndex] = useState<number | null>(null);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const activeAlbum = albums.find((a) => a.id === activeAlbumId) ?? null;

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return albums;
    return albums.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.location.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q),
    );
  }, [albums, searchQuery]);

  useEffect(() => {
    if (!showNewAlbumModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowNewAlbumModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showNewAlbumModal]);

  useEffect(() => {
    if (!activeAlbum || slideshowIndex === null) return;
    const total = activeAlbum.items.length;
    if (total === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSlideshowIndex(null);
      } else if (e.key === 'ArrowRight') {
        setSlideshowIndex((prev) => (prev === null ? null : (prev + 1) % total));
      } else if (e.key === 'ArrowLeft') {
        setSlideshowIndex((prev) => (prev === null ? null : (prev - 1 + total) % total));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeAlbum, slideshowIndex]);

  const handleCreateAlbumSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!albumTitle.trim()) {
      setAlbumError('Album title is required.');
      return;
    }
    onCreateAlbum({
      title: albumTitle.trim(),
      eventDate: albumDate,
      location: albumLocation.trim() || 'Family Home',
      coverUrl: DEFAULT_FALLBACK_PHOTO,
      summary: albumSummary.trim() || 'Shared family memories and photos.',
      eventId: '',
    });
    setAlbumTitle('');
    setAlbumLocation('');
    setAlbumSummary('');
    setAlbumError(null);
    setShowNewAlbumModal(false);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    setMediaType(isVideo ? 'video' : 'photo');
    setSelectedFile(file);
    const objectUrl = URL.createObjectURL(file);
    setMediaUrl(objectUrl);
  };

  const handleAddMediaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAlbum || isUploadingMedia) return;
    const resolvedUrl = mediaUrl.trim() || DEFAULT_FALLBACK_PHOTO;
    if (!mediaCaption.trim()) {
      setMediaError('Add a short memory caption before saving.');
      return;
    }
    setIsUploadingMedia(true);
    setMediaError(null);
    try {
      await onAddMediaItem(
        activeAlbum.id,
        {
          mediaType,
          url: resolvedUrl,
          caption: mediaCaption.trim(),
          takenAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
          authorName: currentMemberName,
        },
        selectedFile,
      );
      setMediaUrl('');
      setSelectedFile(null);
      setMediaCaption('');
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Unable to upload media memory.');
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const markImageBroken = (key: string) => {
    setBrokenImages((prev) => ({ ...prev, [key]: true }));
  };

  return (
    <div className="space-y-6">
      {/* Header Strip */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Family Memories &amp; Digital Scrapbooks
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Collective photo &amp; video albums organized from finished trips and family milestones.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!activeAlbum ? (
            <div className="relative min-w-[200px] sm:w-56">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search family scrapbooks"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter albums or places..."
                className="w-full pl-8 pr-3 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-teal-600"
              />
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => setShowNewAlbumModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>New Scrapbook</span>
          </button>
        </div>
      </div>

      {/* Flashback Spotlight (Facebook Memories style) */}
      {!activeAlbum && !searchQuery.trim() && albums.length > 0 ? (
        <section
          aria-label="Memory Flashback"
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 items-stretch"
        >
          <div className="md:col-span-5 relative min-h-[220px] bg-slate-100 dark:bg-slate-800">
            {!brokenImages[`flash-${albums[0].id}`] && albums[0].coverUrl ? (
              <img
                src={albums[0].coverUrl}
                alt={albums[0].title}
                referrerPolicy="no-referrer"
                onError={() => markImageBroken(`flash-${albums[0].id}`)}
                className="w-full h-full object-cover md:absolute md:inset-0"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-500 dark:text-slate-400">
                <Camera className="w-8 h-8 mb-2" />
                <span className="text-sm font-medium">{albums[0].title}</span>
              </div>
            )}
          </div>
          <div className="md:col-span-7 p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-xs text-teal-800 dark:text-teal-300 font-medium">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Recent Family Flashback</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-nums">{albums[0].eventDate}</span>
              </div>
              <h3 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {albums[0].title}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {albums[0].summary}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {albums[0].location} · {albums[0].items.length} saved memories
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={() => onSelectAlbum(albums[0].id)}
                className="px-4 py-2 min-h-[40px] rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Open Collective Album
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* Album Detail View OR Album Grid */}
      {activeAlbum ? (
        <div className="space-y-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onSelectAlbum(null);
                  setSlideshowIndex(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>All Scrapbooks</span>
              </button>

              {activeAlbum.items.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setSlideshowIndex(0)}
                  className="px-3.5 py-1.5 min-h-[36px] rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:bg-slate-800 dark:hover:bg-slate-200 cursor-pointer"
                >
                  Start Collective Slideshow
                </button>
              ) : null}
            </div>

            <div>
              <h3 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
                {activeAlbum.title}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-2">
                <span className="font-mono-nums">{activeAlbum.eventDate}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {activeAlbum.location}
                </span>
                <span aria-hidden="true">·</span>
                <span>{activeAlbum.items.length} moments</span>
              </p>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">
                {activeAlbum.summary}
              </p>
            </div>

            {/* Add Photo / Video Form */}
            <form
              onSubmit={handleAddMediaSubmit}
              className="border-t border-slate-100 dark:border-slate-800 pt-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
            >
              <div className="md:col-span-3 space-y-1">
                <label
                  htmlFor="media-file-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Upload Photo or Video
                </label>
                <input
                  id="media-file-input"
                  type="file"
                  accept="image/*,video/*"
                  onChange={handleFileSelect}
                  className="block w-full text-xs text-slate-600 dark:text-slate-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-200 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-slate-50 dark:file:bg-slate-800 file:text-slate-700 dark:file:text-slate-200 hover:file:bg-slate-100 dark:hover:file:bg-slate-700"
                />
              </div>
              <div className="md:col-span-3 space-y-1">
                <label
                  htmlFor="media-url-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Or Media URL
                </label>
                <input
                  id="media-url-input"
                  type="text"
                  value={mediaUrl}
                  onChange={(e) => {
                    setMediaUrl(e.target.value);
                    setSelectedFile(null);
                  }}
                  placeholder="Optional image/video URL"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-4 space-y-1">
                <label
                  htmlFor="media-caption-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Memory Caption
                </label>
                <input
                  id="media-caption-input"
                  type="text"
                  value={mediaCaption}
                  onChange={(e) => setMediaCaption(e.target.value)}
                  placeholder="What happened in this moment?"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={isUploadingMedia}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] rounded-lg bg-teal-700 text-white text-xs font-medium hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{isUploadingMedia ? 'Uploading...' : 'Add Memory'}</span>
                </button>
              </div>
              {mediaError ? (
                <p className="md:col-span-12 text-xs text-rose-700 dark:text-rose-400">
                  {mediaError}
                </p>
              ) : null}
            </form>
          </div>

          {/* Media Items Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {activeAlbum.items.map((item, idx) => (
              <article
                key={item.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => setSlideshowIndex(idx)}
                  aria-label={`Open ${item.caption} in slideshow`}
                  className="aspect-4/3 w-full bg-slate-100 dark:bg-slate-800 relative overflow-hidden cursor-pointer block"
                >
                  {item.mediaType === 'video' ? (
                    <video
                      src={item.url}
                      controls
                      className="w-full h-full object-cover"
                    />
                  ) : !brokenImages[item.id] ? (
                    <img
                      src={item.url}
                      alt={item.caption}
                      referrerPolicy="no-referrer"
                      onError={() => markImageBroken(item.id)}
                      className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-200"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-slate-500 dark:text-slate-400">
                      <Film className="w-7 h-7 mb-1.5" />
                      <span className="text-xs text-center">{item.caption}</span>
                    </div>
                  )}
                </button>
                <div className="p-4 space-y-1.5">
                  <p className="text-sm text-slate-900 dark:text-slate-100 leading-snug">
                    {item.caption}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Added by {item.authorName} ·{' '}
                    <span className="font-mono-nums">{item.takenAt}</span>
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredAlbums.length === 0 ? (
            <div className="md:col-span-2 lg:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                No scrapbooks match your search.
              </p>
            </div>
          ) : (
            filteredAlbums.map((album) => (
              <article
                key={album.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="aspect-4/3 bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    {!brokenImages[album.id] && album.coverUrl ? (
                      <img
                        src={album.coverUrl}
                        alt={album.title}
                        referrerPolicy="no-referrer"
                        onError={() => markImageBroken(album.id)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-slate-500 dark:text-slate-400">
                        <Camera className="w-8 h-8 mb-2" />
                        <span className="text-sm font-medium">{album.title}</span>
                      </div>
                    )}
                  </div>
                  <div className="p-4 space-y-1.5">
                    <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                      {album.title}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-mono-nums">{album.eventDate}</span> · {album.location}{' '}
                      · {album.items.length} items
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                      {album.summary}
                    </p>
                  </div>
                </div>
                <div className="px-4 pb-4">
                  <button
                    type="button"
                    onClick={() => onSelectAlbum(album.id)}
                    className="w-full py-2 px-3 min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  >
                    View Scrapbook
                  </button>
                </div>
              </article>
            ))
          )}
        </div>
      )}

      {/* Slideshow Lightbox */}
      {activeAlbum && slideshowIndex !== null && activeAlbum.items[slideshowIndex] ? (
        <div
          className="fixed inset-0 z-50 bg-slate-950/92 flex flex-col items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Scrapbook collective slideshow"
        >
          <div className="max-w-3xl w-full space-y-4">
            <div className="flex items-center justify-between text-white">
              <div>
                <h4 className="text-base font-semibold">{activeAlbum.title}</h4>
                <p className="text-xs text-slate-300 font-mono-nums">
                  {slideshowIndex + 1} / {activeAlbum.items.length}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSlideshowIndex(null)}
                aria-label="Close slideshow"
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative aspect-4/3 bg-black rounded-xl overflow-hidden flex items-center justify-center">
              {activeAlbum.items[slideshowIndex].mediaType === 'video' ? (
                <video
                  src={activeAlbum.items[slideshowIndex].url}
                  controls
                  autoPlay
                  className="w-full h-full object-contain"
                />
              ) : (
                <img
                  src={activeAlbum.items[slideshowIndex].url}
                  alt={activeAlbum.items[slideshowIndex].caption}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain"
                />
              )}
            </div>

            <div className="flex items-center justify-between gap-4 text-white">
              <p className="text-sm text-slate-200">
                {activeAlbum.items[slideshowIndex].caption}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setSlideshowIndex(
                      (slideshowIndex - 1 + activeAlbum.items.length) % activeAlbum.items.length,
                    )
                  }
                  aria-label="Previous memory"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSlideshowIndex((slideshowIndex + 1) % activeAlbum.items.length)
                  }
                  aria-label="Next memory"
                  className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* New Scrapbook Modal */}
      {showNewAlbumModal ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/65 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-album-title"
        >
          <form
            onSubmit={handleCreateAlbumSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3
                id="new-album-title"
                className="text-lg font-semibold text-slate-900 dark:text-slate-100"
              >
                Create Family Scrapbook
              </h3>
              <button
                type="button"
                onClick={() => setShowNewAlbumModal(false)}
                aria-label="Close new scrapbook modal"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {albumError ? (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 rounded-lg p-2.5">
                {albumError}
              </p>
            ) : null}
            <div className="space-y-1.5">
              <label
                htmlFor="album-title-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Album Title
              </label>
              <input
                id="album-title-input"
                type="text"
                value={albumTitle}
                onChange={(e) => setAlbumTitle(e.target.value)}
                placeholder="e.g., Tahoe Winter Cabin"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="album-date-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Activity Date
                </label>
                <input
                  id="album-date-input"
                  type="date"
                  value={albumDate}
                  onChange={(e) => setAlbumDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono-nums text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="album-location-input"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Location
                </label>
                <input
                  id="album-location-input"
                  type="text"
                  value={albumLocation}
                  onChange={(e) => setAlbumLocation(e.target.value)}
                  placeholder="City or park"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="album-summary-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Story Summary
              </label>
              <textarea
                id="album-summary-input"
                rows={2}
                value={albumSummary}
                onChange={(e) => setAlbumSummary(e.target.value)}
                placeholder="Favorite highlights from the trip..."
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowNewAlbumModal(false)}
                className="px-4 py-2 min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 min-h-[40px] rounded-lg bg-teal-700 text-white text-sm font-medium hover:bg-teal-800 cursor-pointer"
              >
                Create Album
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};
