import {
  AlertTriangle,
  Bookmark,
  BookmarkCheck,
  Clock,
  FileText,
  Film,
  Home,
  Info,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  MonitorSmartphone,
  Play,
  Radio,
  Search,
  Tv,
  User as UserIcon,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  authorizeFirestorePlayback,
  fetchSubscriberCatalog,
  fetchUserAccountState,
  revokeOwnUserDevice,
  saveUserWatchHistory,
  toggleUserFavorite,
  type UserSessionRow,
} from '../lib/firestoreRepo';
import type {
  Channel,
  Episode,
  FavoriteItem,
  Movie,
  PlaybackSessionPayload,
  Series,
  SubscriberUser,
  WatchHistoryItem,
} from '../types';
import { BrandMark } from './BrandMark';
import { HlsPlayerModal, type PlayerMediaItem } from './HlsPlayerModal';
import { LearnMoreModal } from './LearnMoreModal';
import { MediaCard } from './MediaCard';
import { MovieDetailModal } from './MovieDetailModal';
import { PrivacyPolicyModal } from './PrivacyPolicyModal';
import { SeriesDetailModal } from './SeriesDetailModal';
import { TermsOfUseModal } from './TermsOfUseModal';

type NavTab = 'home' | 'live' | 'movies' | 'series' | 'favorites' | 'history' | 'account';

interface StreamingAppProps {
  session: PlaybackSessionPayload;
  onSessionExpired: (reason: string) => void;
  onLogout: () => void;
}

export const StreamingApp: React.FC<StreamingAppProps> = ({
  session,
  onSessionExpired,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [channels, setChannels] = useState<Channel[]>([]);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [series, setSeries] = useState<Series[]>([]);
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [history, setHistory] = useState<WatchHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessError, setAccessError] = useState<string | null>(null);

  // Search
  const [channelSearch, setChannelSearch] = useState('');
  const [vodSearch, setVodSearch] = useState('');

  // Modals & Player
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const [selectedSeries, setSelectedSeries] = useState<Series | null>(null);
  const [playerMedia, setPlayerMedia] = useState<PlayerMediaItem | null>(null);

  // Account info
  const [accountUser, setAccountUser] = useState<SubscriberUser>(session.user);
  const [accountSessions, setAccountSessions] = useState<UserSessionRow[]>([]);

  // Adult Channel Password Prompt
  const [unlockedChannelPasswords, setUnlockedChannelPasswords] = useState<Record<string, string>>({});
  const [channelUnlockPrompt, setChannelUnlockPrompt] = useState<{
    channel: Channel;
    extra?: Partial<PlayerMediaItem>;
  } | null>(null);
  const [channelPinInput, setChannelPinInput] = useState('');
  const [channelPinError, setChannelPinError] = useState<string | null>(null);
  const [unlockingChannel, setUnlockingChannel] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showTermsModal, setShowTermsModal] = useState(false);
  const [showLearnMoreModal, setShowLearnMoreModal] = useState(false);

  const mainViewportRef = useRef<HTMLDivElement>(null);
  const playerMediaRef = useRef<PlayerMediaItem | null>(null);
  playerMediaRef.current = playerMedia;

  const fetchCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchSubscriberCatalog(session.user.id);
      setChannels(data.channels);
      setMovies(data.movies);
      setSeries(data.series);
      setFavorites(data.favorites);
      setHistory(data.history);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Não foi possível carregar o catálogo.';
      if (msg.includes('Sessão expirada') || msg.includes('Missing or insufficient permissions')) {
        onSessionExpired('Acesso encerrado ou pendente de liberação no Firestore.');
        return;
      }
      setAccessError(msg);
    } finally {
      setLoading(false);
    }
  }, [onSessionExpired, session.user.id]);

  const fetchAccount = useCallback(async () => {
    try {
      const data = await fetchUserAccountState(session.user.id);
      if (data.user) setAccountUser(data.user);
      setAccountSessions(data.sessions);
    } catch {
      // Ignore transient error
    }
  }, [session.user.id]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    if (activeTab === 'account') {
      fetchAccount();
    }
  }, [activeTab, fetchAccount]);

  // TV Remote D-Pad Arrow Navigation when player is closed
  useEffect(() => {
    if (playerMedia) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;

      const focusables = Array.from(
        document.querySelectorAll<HTMLElement>('[data-tv-focusable="true"]:not([disabled])')
      ).filter((el) => el.offsetParent !== null);

      if (focusables.length === 0) return;
      const currentIdx = focusables.indexOf(document.activeElement as HTMLElement);
      if (currentIdx === -1) {
        e.preventDefault();
        focusables[0].focus();
        return;
      }

      e.preventDefault();
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        const next = focusables[(currentIdx + 1) % focusables.length];
        next.focus();
        next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else {
        const prev = focusables[(currentIdx - 1 + focusables.length) % focusables.length];
        prev.focus();
        prev.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playerMedia]);

  // Firestore playback authorization before opening player
  const authorizeAndPlay = useCallback(
    async (
      itemType: 'channel' | 'movie' | 'episode',
      itemId: string,
      extra?: Partial<PlayerMediaItem>,
      channelPasswordOverride?: string
    ): Promise<boolean> => {
      setAccessError(null);
      const targetChannel = itemType === 'channel' ? channels.find((c) => c.id === itemId) : undefined;
      const effectiveChannelPwd =
        itemType === 'channel'
          ? (channelPasswordOverride ?? unlockedChannelPasswords[itemId])
          : undefined;

      if (itemType === 'channel' && targetChannel?.has_password && !effectiveChannelPwd) {
        setPlayerMedia(null);
        setChannelPinInput('');
        setChannelPinError(null);
        setChannelUnlockPrompt({ channel: targetChannel, extra });
        return false;
      }

      try {
        const seriesContext =
          itemType === 'episode' && extra?.seriesId && extra?.seasonId
            ? {
                seriesId: extra.seriesId,
                seasonId: extra.seasonId,
                seriesTitle: extra.title || 'Série',
              }
            : undefined;

        const data = await authorizeFirestorePlayback(
          session.user.id,
          session.sessionId,
          session.user.username,
          itemType,
          itemId,
          seriesContext,
          effectiveChannelPwd
        );

        let posterUrl = extra?.posterUrl || '';
        if (!posterUrl) {
          if (itemType === 'channel') {
            posterUrl = targetChannel?.logo_url || '';
          } else if (itemType === 'movie') {
            posterUrl = movies.find((m) => m.id === itemId)?.poster_url || '';
          } else if (itemType === 'episode' && extra?.seriesId) {
            posterUrl = series.find((s) => s.id === extra.seriesId)?.poster_url || '';
          }
        }

        if (itemType === 'channel' && effectiveChannelPwd) {
          setUnlockedChannelPasswords((prev) => ({ ...prev, [itemId]: effectiveChannelPwd }));
        }

        setSelectedMovie(null);
        setSelectedSeries(null);
        setPlayerMedia({
          itemType,
          itemId,
          title: data.title,
          subtitle: data.subtitle,
          streamUrl: data.streamUrl,
          posterUrl,
          ...extra,
        });
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Falha ao validar reprodução.';
        if (msg === 'CANAL_SENHA_NECESSARIA' || msg === 'CANAL_SENHA_INCORRETA') {
          setUnlockedChannelPasswords((prev) => {
            const copy = { ...prev };
            delete copy[itemId];
            return copy;
          });
          if (targetChannel) {
            setPlayerMedia(null);
            setChannelPinError(msg === 'CANAL_SENHA_INCORRETA' ? 'Senha incorreta para este canal.' : null);
            setChannelUnlockPrompt({ channel: targetChannel, extra });
          } else {
            setAccessError('Senha necessária para este canal adulto.');
          }
          return false;
        }
        if (
          msg.includes('sessão foi encerrada') ||
          msg.includes('bloqueado ou expirado') ||
          msg.includes('Sessão encerrada')
        ) {
          onSessionExpired(msg);
          return false;
        }
        setAccessError(msg);
        return false;
      }
    },
    [
      channels,
      movies,
      onSessionExpired,
      series,
      session.sessionId,
      session.user.id,
      session.user.username,
      unlockedChannelPasswords,
    ]
  );

  const handleSaveProgress = useCallback(
    async (
      itemType: 'channel' | 'movie' | 'episode',
      itemId: string,
      progressSeconds: number,
      durationSeconds: number,
      completed: boolean
    ) => {
      try {
        const active = playerMediaRef.current;
        let title = active?.itemId === itemId ? active.title : '';
        let subtitle = active?.itemId === itemId ? active.subtitle : '';
        let posterUrl = active?.itemId === itemId ? active.posterUrl || '' : '';
        let streamUrl = active?.itemId === itemId ? active.streamUrl : '';
        let seriesId = active?.itemId === itemId ? active.seriesId || '' : '';
        let seasonId = active?.itemId === itemId ? active.seasonId || '' : '';
        let episodeNumber = active?.itemId === itemId ? active.episodeNumber || 0 : 0;

        if (!streamUrl) {
          if (itemType === 'channel') {
            const ch = channels.find((c) => c.id === itemId);
            if (ch) {
              title = title || ch.name;
              subtitle = subtitle || 'Ao vivo';
              posterUrl = posterUrl || ch.logo_url;
              streamUrl = ch.stream_url;
            }
          } else if (itemType === 'movie') {
            const mv = movies.find((m) => m.id === itemId);
            if (mv) {
              title = title || mv.title;
              subtitle = subtitle || `${mv.genre} · ${mv.release_year}`;
              posterUrl = posterUrl || mv.poster_url;
              streamUrl = mv.stream_url;
            }
          }
        }

        if (!streamUrl) return;

        await saveUserWatchHistory({
          subscriberId: session.user.id,
          itemType,
          itemId,
          title,
          subtitle,
          posterUrl,
          streamUrl,
          seriesId,
          seasonId,
          episodeNumber,
          progressSeconds,
          durationSeconds,
          completed,
        });
        fetchCatalog();
      } catch {
        // Silent retry on next save
      }
    },
    [channels, fetchCatalog, movies, session.user.id]
  );

  const handleToggleFavorite = useCallback(
    async (itemType: 'channel' | 'movie' | 'series', itemId: string) => {
      try {
        await toggleUserFavorite(session.user.id, itemType, itemId);
        fetchCatalog();
      } catch {
        // Ignore
      }
    },
    [fetchCatalog, session.user.id]
  );

  const isFavorited = useCallback(
    (itemType: 'channel' | 'movie' | 'series', itemId: string) =>
      favorites.some((f) => f.item_type === itemType && f.item_id === itemId),
    [favorites]
  );

  const playSeriesEpisode = useCallback(
    (ser: Series, ep: Episode, resumeSeconds = 0) => {
      const allEps = (ser.seasons || []).flatMap((s) => s.episodes);
      const currentIdx = allEps.findIndex((x) => x.id === ep.id);
      const nextEp = currentIdx >= 0 && currentIdx + 1 < allEps.length ? allEps[currentIdx + 1] : undefined;

      authorizeAndPlay('episode', ep.id, {
        title: ser.title,
        posterUrl: ser.poster_url,
        seriesId: ser.id,
        seasonId: ep.season_id,
        episodeNumber: ep.episode_number,
        resumeSeconds,
        hasNextEpisode: Boolean(nextEp),
        onNextEpisode: nextEp ? () => playSeriesEpisode(ser, nextEp, 0) : undefined,
      });
    },
    [authorizeAndPlay]
  );

  const heroMovie = useMemo(
    () => movies.find((m) => m.featured) || movies[0] || null,
    [movies]
  );

  const filteredChannels = useMemo(
    () =>
      channels.filter((c) => {
        if (!channelSearch.trim()) return true;
        return c.name.toLowerCase().includes(channelSearch.toLowerCase());
      }),
    [channels, channelSearch]
  );

  const filteredMovies = useMemo(
    () =>
      movies.filter((m) => {
        if (!vodSearch.trim()) return true;
        return m.title.toLowerCase().includes(vodSearch.toLowerCase());
      }),
    [movies, vodSearch]
  );

  const filteredSeries = useMemo(
    () =>
      series.filter((s) => {
        if (!vodSearch.trim()) return true;
        return s.title.toLowerCase().includes(vodSearch.toLowerCase());
      }),
    [series, vodSearch]
  );

  const continueWatching = useMemo(
    () => history.filter((h) => h.item_type !== 'channel' && !h.completed && h.progress_seconds > 5),
    [history]
  );

  const navItems: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'home', label: 'Início', icon: Home },
    { id: 'live', label: 'TV ao vivo', icon: Radio },
    { id: 'movies', label: 'Filmes', icon: Film },
    { id: 'series', label: 'Séries', icon: Tv },
    { id: 'favorites', label: 'Favoritos', icon: Bookmark },
    { id: 'history', label: 'Histórico', icon: Clock },
    { id: 'account', label: 'Minha conta', icon: UserIcon },
  ];

  const getMovieResume = (movieId: string): number => {
    const row = history.find((h) => h.item_type === 'movie' && h.item_id === movieId && !h.completed);
    return row ? row.progress_seconds : 0;
  };

  return (
    <div className="min-h-screen bg-[#060D1A] text-slate-100 flex">
      {/* Desktop / Android TV Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[#081224] border-r border-[#122544] z-30">
        <div className="px-6 py-6 border-b border-[#122544]">
          <BrandMark />
        </div>

        <nav className="flex-1 px-4 py-6 flex flex-col gap-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tv-focusable="true"
                onClick={() => {
                  setActiveTab(item.id);
                  mainViewportRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex items-center gap-3.5 rounded-xl px-4 py-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#12294D] text-white border border-[#21467D]'
                    : 'text-slate-400 hover:bg-[#0C1B34] hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className={`h-5 w-5 shrink-0 ${active ? 'text-[#F97316]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#122544]">
          <div className="mb-3 px-2">
            <p className="text-xs font-semibold text-white truncate">{accountUser.name}</p>
            <p className="text-[11px] text-slate-400 font-mono-tabular">
              Válido até {new Date(accountUser.expires_at).toLocaleDateString('pt-BR')}
            </p>
          </div>
          <button
            type="button"
            data-tv-focusable="true"
            onClick={onLogout}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-2.5 text-sm font-medium text-slate-300 hover:bg-red-950/50 hover:text-red-200 transition-colors"
          >
            <LogOut className="h-4 w-4 text-[#F97316]" />
            <span>Sair</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        ref={mainViewportRef}
        className="flex-1 md:pl-64 pb-24 md:pb-12 min-w-0"
      >
        {/* Mobile Compact Top Header */}
        <header className="md:hidden sticky top-0 z-30 flex items-center justify-between px-4 py-3 bg-[#081224]/95 backdrop-blur-md border-b border-[#122544]">
          <BrandMark compact />
          <button
            type="button"
            onClick={onLogout}
            className="flex items-center gap-1.5 rounded-lg bg-[#0F213E] border border-[#1E3B68] px-3 py-1.5 text-xs font-medium text-slate-200"
          >
            <LogOut className="h-3.5 w-3.5 text-[#F97316]" />
            <span>Sair</span>
          </button>
        </header>

        {accessError && (
          <div className="mx-6 mt-5 flex items-center justify-between gap-4 rounded-xl bg-red-950/60 border border-red-700/60 px-4 py-3 text-sm text-red-200">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="h-4 w-4 text-red-400 shrink-0" />
              <span>{accessError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAccessError(null)}
              className="text-xs font-semibold text-red-300 hover:text-white"
            >
              Fechar
            </button>
          </div>
        )}

        {loading ? (
          <div className="p-6 sm:p-10 grid grid-cols-2 sm:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="aspect-[3/4] rounded-xl bg-[#0C1A32] animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* ==================== INÍCIO ==================== */}
            {activeTab === 'home' && (
              <div className="flex flex-col gap-10">
                {/* Hero Banner */}
                {heroMovie && (
                  <section className="relative h-[420px] sm:h-[480px] w-full overflow-hidden border-b border-[#122544]">
                    <img
                      src={heroMovie.banner_url || heroMovie.poster_url}
                      alt={heroMovie.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#060D1A] via-[#060D1A]/65 to-transparent" />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#060D1A]/95 via-[#060D1A]/50 to-transparent" />

                    <div className="absolute bottom-0 left-0 right-0 p-6 sm:p-10 max-w-2xl">
                      <p className="text-xs font-semibold tracking-wide text-[#F97316] mb-2">
                        Destaque na LINKCERTO TV HD
                      </p>
                      <h1
                        className="font-display text-3xl sm:text-5xl font-extrabold text-white leading-tight"
                        style={{ textWrap: 'balance' }}
                      >
                        {heroMovie.title}
                      </h1>
                      <p className="mt-2 text-xs sm:text-sm text-slate-300">
                        {heroMovie.genre} · {heroMovie.release_year} · {heroMovie.rating} · {heroMovie.duration_minutes} min
                      </p>
                      <p className="mt-3 text-sm text-slate-300 line-clamp-2 leading-relaxed">
                        {heroMovie.description}
                      </p>
                      <div className="mt-6 flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => authorizeAndPlay('movie', heroMovie.id, { resumeSeconds: getMovieResume(heroMovie.id) })}
                          className="flex items-center gap-2 rounded-lg bg-[#F97316] px-6 py-3 text-sm font-semibold text-white hover:bg-[#EA580C] transition-colors"
                        >
                          <Play className="h-4 w-4 fill-current" />
                          <span>Assistir Agora</span>
                        </button>
                        <button
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => setSelectedMovie(heroMovie)}
                          className="flex items-center gap-2 rounded-lg bg-[#0F213E]/90 border border-[#23457A] px-5 py-3 text-sm font-medium text-slate-100 hover:border-[#F97316] transition-colors"
                        >
                          <Info className="h-4 w-4" />
                          <span>Mais Detalhes</span>
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                <div className="px-6 sm:px-10 flex flex-col gap-10">
                  {/* Continue Assistindo */}
                  {continueWatching.length > 0 && (
                    <section>
                      <h2 className="font-display text-xl font-bold text-white mb-4">
                        Continue assistindo
                      </h2>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {continueWatching.slice(0, 5).map((item) => {
                          const pct =
                            item.duration_seconds > 0
                              ? Math.round((item.progress_seconds / item.duration_seconds) * 100)
                              : 10;
                          return (
                            <MediaCard
                              key={`${item.item_type}-${item.item_id}`}
                              title={item.title || 'Título'}
                              meta={`${item.subtitle || ''} · ${Math.floor(item.progress_seconds / 60)} min`}
                              imageUrl={item.poster_url}
                              progressPercent={pct}
                              onClick={() => {
                                if (item.item_type === 'movie') {
                                  authorizeAndPlay('movie', item.item_id, { resumeSeconds: item.progress_seconds });
                                } else if (item.item_type === 'episode') {
                                  const ser = series.find((s) => s.id === item.series_id);
                                  const ep = ser?.seasons?.flatMap((se) => se.episodes).find((e) => e.id === item.item_id);
                                  if (ser && ep) {
                                    playSeriesEpisode(ser, ep, item.progress_seconds);
                                  } else {
                                    authorizeAndPlay('episode', item.item_id, {
                                      title: item.title || 'Série',
                                      seriesId: item.series_id,
                                      seasonId: item.season_id,
                                      episodeNumber: item.episode_number,
                                      posterUrl: item.poster_url,
                                      resumeSeconds: item.progress_seconds,
                                    });
                                  }
                                }
                              }}
                            />
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* Canais ao Vivo */}
                  {channels.length > 0 && (
                    <section>
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="font-display text-xl font-bold text-white">Canais ao vivo</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('live')}
                          className="text-xs font-semibold text-[#F97316] hover:underline"
                        >
                          Ver todos os canais
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {channels.slice(0, 5).map((ch) => (
                          <MediaCard
                            key={ch.id}
                            title={ch.name}
                            meta={
                              ch.has_password
                                ? 'Ao vivo · +18 · Senha'
                                : ch.is_adult
                                  ? 'Ao vivo · +18'
                                  : 'Ao vivo'
                            }
                            imageUrl={ch.logo_url}
                            aspect="landscape"
                            isLive
                            onClick={() =>
                              authorizeAndPlay('channel', ch.id, {
                                channelList: channels,
                              })
                            }
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Filmes em Destaque */}
                  {movies.length > 0 && (
                    <section>
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="font-display text-xl font-bold text-white">Filmes em destaque</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('movies')}
                          className="text-xs font-semibold text-[#F97316] hover:underline"
                        >
                          Explorar catálogo
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {movies.map((m) => (
                          <MediaCard
                            key={m.id}
                            title={m.title}
                            meta={`${m.genre} · ${m.release_year}`}
                            imageUrl={m.poster_url}
                            onClick={() => setSelectedMovie(m)}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Séries & Últimos Adicionados */}
                  {series.length > 0 && (
                    <section>
                      <div className="flex items-center justify-between mb-4">
                        <h2 className="font-display text-xl font-bold text-white">Séries e lançamentos</h2>
                        <button
                          type="button"
                          onClick={() => setActiveTab('series')}
                          className="text-xs font-semibold text-[#F97316] hover:underline"
                        >
                          Ver séries
                        </button>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                        {series.map((s) => (
                          <MediaCard
                            key={s.id}
                            title={s.title}
                            meta={`${s.genre} · ${s.seasons?.length || 1} temp.`}
                            imageUrl={s.poster_url}
                            onClick={() => setSelectedSeries(s)}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            )}

            {/* ==================== TV AO VIVO ==================== */}
            {activeTab === 'live' && (
              <div className="p-6 sm:p-10 flex flex-col gap-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">TV ao vivo</h1>
                    <p className="text-sm text-slate-400">
                      Selecione um canal para iniciar a transmissão HLS em tela cheia.
                    </p>
                  </div>

                  <div className="relative w-full sm:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={channelSearch}
                      onChange={(e) => setChannelSearch(e.target.value)}
                      placeholder="Buscar canal..."
                      className="w-full rounded-lg bg-[#0B172C] border border-[#1E3B68] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                </div>

                {filteredChannels.length === 0 ? (
                  <div className="rounded-2xl bg-[#0A162B] border border-[#172C4D] p-10 text-center text-sm text-slate-400">
                    {channels.length === 0
                      ? 'Nenhum canal cadastrado no momento.'
                      : 'Nenhum canal encontrado para esta busca.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredChannels.map((ch) => {
                      const fav = isFavorited('channel', ch.id);
                      return (
                        <div
                          key={ch.id}
                          className="flex items-center justify-between gap-3 rounded-xl bg-[#0B172C] border border-[#183159] p-4 hover:border-[#2F5899] transition-colors"
                        >
                          <button
                            type="button"
                            data-tv-focusable="true"
                            onClick={() =>
                              authorizeAndPlay('channel', ch.id, {
                                channelList: filteredChannels,
                              })
                            }
                            className="flex items-center gap-3.5 flex-1 min-w-0 text-left"
                          >
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl bg-[#102547] border border-[#1E447A] overflow-hidden">
                              {ch.logo_url ? (
                                <img
                                  src={ch.logo_url}
                                  alt={ch.name}
                                  referrerPolicy="no-referrer"
                                  className="h-full w-full object-contain p-1.5"
                                />
                              ) : (
                                <Tv className="h-6 w-6 text-[#F97316]" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                {ch.has_password && (
                                  <Lock className="h-3.5 w-3.5 text-[#F97316] shrink-0" />
                                )}
                                <h3 className="font-display text-sm font-bold text-white truncate">
                                  {ch.name}
                                </h3>
                              </div>
                              <p className="text-xs text-slate-400 truncate">
                                {ch.has_password
                                  ? 'Transmissão ao vivo · +18 · Protegido por senha'
                                  : ch.is_adult
                                    ? 'Transmissão ao vivo · +18'
                                    : 'Transmissão ao vivo'}
                              </p>
                              {ch.description && (
                                <p className="mt-1 text-[11px] text-slate-500 truncate">
                                  {ch.description}
                                </p>
                              )}
                            </div>
                          </button>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleToggleFavorite('channel', ch.id)}
                              title={fav ? 'Remover dos favoritos' : 'Favoritar canal'}
                              className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#0F213E] border border-[#1E3B68] text-slate-300 hover:border-[#F97316]"
                            >
                              {fav ? (
                                <BookmarkCheck className="h-4 w-4 text-[#F97316]" />
                              ) : (
                                <Bookmark className="h-4 w-4" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                authorizeAndPlay('channel', ch.id, {
                                  channelList: filteredChannels,
                                })
                              }
                              aria-label={`Assistir ${ch.name}`}
                              className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#F97316] text-white hover:bg-[#EA580C]"
                            >
                              <Play className="h-4 w-4 fill-current ml-0.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== FILMES VOD ==================== */}
            {activeTab === 'movies' && (
              <div className="p-6 sm:p-10 flex flex-col gap-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Filmes VOD</h1>
                    <p className="text-sm text-slate-400">
                      Catálogo sob demanda com retomada automática de reprodução.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={vodSearch}
                      onChange={(e) => setVodSearch(e.target.value)}
                      placeholder="Buscar filmes..."
                      className="w-full rounded-lg bg-[#0B172C] border border-[#1E3B68] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                </div>

                {filteredMovies.length === 0 ? (
                  <div className="rounded-2xl bg-[#0A162B] border border-[#172C4D] p-10 text-center text-sm text-slate-400">
                    Nenhum filme encontrado.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
                    {filteredMovies.map((m) => (
                      <MediaCard
                        key={m.id}
                        title={m.title}
                        meta={`${m.genre} · ${m.release_year} · ${m.duration_minutes} min`}
                        imageUrl={m.poster_url}
                        onClick={() => setSelectedMovie(m)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ==================== SÉRIES ==================== */}
            {activeTab === 'series' && (
              <div className="p-6 sm:p-10 flex flex-col gap-6">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Séries</h1>
                    <p className="text-sm text-slate-400">
                      Temporadas organizadas com avanço automático para o próximo episódio.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                    <input
                      type="search"
                      value={vodSearch}
                      onChange={(e) => setVodSearch(e.target.value)}
                      placeholder="Buscar séries..."
                      className="w-full rounded-lg bg-[#0B172C] border border-[#1E3B68] py-2.5 pl-10 pr-4 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                    />
                  </div>
                </div>

                {filteredSeries.length === 0 ? (
                  <div className="rounded-2xl bg-[#0A162B] border border-[#172C4D] p-10 text-center text-sm text-slate-400">
                    Nenhuma série encontrada.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
                    {filteredSeries.map((s) => (
                      <MediaCard
                        key={s.id}
                        title={s.title}
                        meta={`${s.genre} · ${s.release_year} · ${s.seasons?.length || 1} temp.`}
                        imageUrl={s.poster_url}
                        onClick={() => setSelectedSeries(s)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ==================== FAVORITOS ==================== */}
            {activeTab === 'favorites' && (
              <div className="p-6 sm:p-10 flex flex-col gap-6">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Favoritos</h1>
                  <p className="text-sm text-slate-400">
                    Canais, filmes e séries salvos na sua conta.
                  </p>
                </div>

                {favorites.length === 0 ? (
                  <div className="rounded-2xl bg-[#0A162B] border border-[#172C4D] p-10 text-center text-sm text-slate-400">
                    Você ainda não adicionou nenhum item aos favoritos.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-5">
                    {favorites.map((fav) => {
                      if (fav.item_type === 'movie') {
                        const m = movies.find((x) => x.id === fav.item_id);
                        if (!m) return null;
                        return (
                          <MediaCard
                            key={`fav-m-${m.id}`}
                            title={m.title}
                            meta={`Filme · ${m.genre}`}
                            imageUrl={m.poster_url}
                            onClick={() => setSelectedMovie(m)}
                          />
                        );
                      }
                      if (fav.item_type === 'series') {
                        const s = series.find((x) => x.id === fav.item_id);
                        if (!s) return null;
                        return (
                          <MediaCard
                            key={`fav-s-${s.id}`}
                            title={s.title}
                            meta={`Série · ${s.genre}`}
                            imageUrl={s.poster_url}
                            onClick={() => setSelectedSeries(s)}
                          />
                        );
                      }
                      const ch = channels.find((x) => x.id === fav.item_id);
                      if (!ch) return null;
                      return (
                        <MediaCard
                          key={`fav-c-${ch.id}`}
                          title={ch.name}
                          meta={
                            ch.has_password
                              ? 'Canal ao vivo · +18 · Senha'
                              : ch.is_adult
                                ? 'Canal ao vivo · +18'
                                : 'Canal ao vivo'
                          }
                          imageUrl={ch.logo_url}
                          aspect="landscape"
                          isLive
                          onClick={() => authorizeAndPlay('channel', ch.id, { channelList: channels })}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== HISTÓRICO ==================== */}
            {activeTab === 'history' && (
              <div className="p-6 sm:p-10 flex flex-col gap-6">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Histórico</h1>
                  <p className="text-sm text-slate-400">
                    Retome exatamente de onde parou nos seus dispositivos.
                  </p>
                </div>

                {history.length === 0 ? (
                  <div className="rounded-2xl bg-[#0A162B] border border-[#172C4D] p-10 text-center text-sm text-slate-400">
                    Nenhum conteúdo reproduzido até o momento.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {history.map((item) => {
                      const pct =
                        item.duration_seconds > 0
                          ? Math.round((item.progress_seconds / item.duration_seconds) * 100)
                          : 0;
                      return (
                        <button
                          key={`${item.item_type}-${item.item_id}`}
                          type="button"
                          data-tv-focusable="true"
                          onClick={() => {
                            if (item.item_type === 'channel') {
                              authorizeAndPlay('channel', item.item_id, { channelList: channels });
                            } else if (item.item_type === 'movie') {
                              authorizeAndPlay('movie', item.item_id, {
                                resumeSeconds: item.completed ? 0 : item.progress_seconds,
                              });
                            } else {
                              const ser = series.find((s) => s.id === item.series_id);
                              const ep = ser?.seasons?.flatMap((se) => se.episodes).find((e) => e.id === item.item_id);
                              if (ser && ep) {
                                playSeriesEpisode(ser, ep, item.completed ? 0 : item.progress_seconds);
                              } else {
                                authorizeAndPlay('episode', item.item_id, {
                                  title: item.title || 'Série',
                                  seriesId: item.series_id,
                                  seasonId: item.season_id,
                                  episodeNumber: item.episode_number,
                                  posterUrl: item.poster_url,
                                  resumeSeconds: item.completed ? 0 : item.progress_seconds,
                                });
                              }
                            }
                          }}
                          className="flex items-center justify-between gap-4 rounded-xl bg-[#0B172C] border border-[#183159] p-4 text-left hover:border-[#F97316] transition-colors"
                        >
                          <div className="min-w-0">
                            <h3 className="font-display text-sm font-bold text-white truncate">
                              {item.title}
                            </h3>
                            <p className="text-xs text-slate-400 truncate">{item.subtitle}</p>
                            <p className="mt-1 text-[11px] font-mono-tabular text-slate-500">
                              {item.item_type === 'channel'
                                ? 'Canal ao vivo'
                                : item.completed
                                ? 'Concluído'
                                : `${Math.floor(item.progress_seconds / 60)} min assistidos (${pct}%)`}
                            </p>
                          </div>
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F97316] text-white">
                            <Play className="h-4 w-4 fill-current ml-0.5" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ==================== MINHA CONTA ==================== */}
            {activeTab === 'account' && (
              <div className="p-6 sm:p-10 flex flex-col gap-8 max-w-4xl">
                <div>
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Minha conta</h1>
                  <p className="text-sm text-slate-400">
                    Informações da assinatura e gerenciamento de telas simultâneas.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-xl bg-[#0B172C] border border-[#183159] p-5">
                    <p className="text-xs text-slate-400">Assinante</p>
                    <p className="mt-1 font-display text-lg font-bold text-white">{accountUser.name}</p>
                    <p className="text-xs text-slate-400 font-mono-tabular">@{accountUser.username}</p>
                  </div>
                  <div className="rounded-xl bg-[#0B172C] border border-[#183159] p-5">
                    <p className="text-xs text-slate-400">Validade do Acesso</p>
                    <p className="mt-1 font-display text-lg font-bold text-white font-mono-tabular">
                      {new Date(accountUser.expires_at).toLocaleDateString('pt-BR')}
                    </p>
                    <p className="text-xs text-emerald-400 font-medium">
                      {accountUser.status === 'active' ? 'Ativo e liberado' : accountUser.status}
                    </p>
                  </div>
                  <div className="rounded-xl bg-[#0B172C] border border-[#183159] p-5">
                    <p className="text-xs text-slate-400">Limite de Dispositivos</p>
                    <p className="mt-1 font-display text-lg font-bold text-white font-mono-tabular">
                      {accountSessions.length} / {accountUser.device_limit} telas
                    </p>
                    <p className="text-xs text-slate-400">Conexões simultâneas</p>
                  </div>
                </div>

                <div className="rounded-xl bg-[#0B172C] border border-[#183159] overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#183159] flex items-center gap-2.5">
                    <MonitorSmartphone className="h-5 w-5 text-[#F97316]" />
                    <h2 className="font-display text-base font-bold text-white">
                      Sessões e Dispositivos Conectados
                    </h2>
                  </div>
                  <div className="divide-y divide-[#14294A]">
                    {accountSessions.map((s) => {
                      const isCurrent = s.id === session.sessionId;
                      return (
                        <div key={s.id} className="flex items-center justify-between gap-4 px-5 py-4">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {s.device_name} {isCurrent ? '(Este dispositivo)' : ''}
                            </p>
                            <p className="text-xs text-slate-400 font-mono-tabular">
                              Sessão autenticada · Ativo em {new Date(s.last_seen_at).toLocaleString('pt-BR')}
                            </p>
                          </div>
                          {!isCurrent && (
                            <button
                              type="button"
                              onClick={async () => {
                                await revokeOwnUserDevice(session.user.id, s.id);
                                fetchAccount();
                              }}
                              className="rounded-lg bg-[#13294B] border border-[#23457A] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-[#F97316] shrink-0"
                            >
                              Desconectar
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-xl bg-[#0B172C] border border-[#183159] p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#13294B] border border-[#23457A] text-[#F97316] shrink-0">
                      <FileText className="h-4 w-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-white">Suporte, Termos e Privacidade</p>
                      <p className="text-xs text-slate-400">
                        WhatsApp:{' '}
                        <a
                          href="https://wa.me/5584996280261"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[#F97316] hover:underline font-medium"
                        >
                          (84) 99628-0261
                        </a>
                        {' · '}E-mail:{' '}
                        <a
                          href="mailto:dyssportoficial@gmail.com"
                          className="text-[#F97316] hover:underline font-medium"
                        >
                          dyssportoficial@gmail.com
                        </a>
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href="https://wa.me/5584996280261"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#F97316] px-4 py-2 text-xs font-semibold text-white hover:bg-[#EA580C] transition-colors"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      <span>Suporte WhatsApp</span>
                    </a>
                    <a
                      href="mailto:dyssportoficial@gmail.com"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#13294B] border border-[#23457A] px-4 py-2 text-xs font-semibold text-white hover:border-[#F97316] transition-colors"
                    >
                      <Mail className="h-3.5 w-3.5 text-[#F97316]" />
                      <span>E-mail de Suporte</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setShowLearnMoreModal(true)}
                      className="rounded-lg bg-[#13294B] border border-[#23457A] px-4 py-2 text-xs font-semibold text-white hover:border-[#F97316] transition-colors"
                    >
                      Saiba Mais
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTermsModal(true)}
                      className="rounded-lg bg-[#13294B] border border-[#23457A] px-4 py-2 text-xs font-semibold text-white hover:border-[#F97316] transition-colors"
                    >
                      Termos de Uso
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPrivacyModal(true)}
                      className="rounded-lg bg-[#13294B] border border-[#23457A] px-4 py-2 text-xs font-semibold text-white hover:border-[#F97316] transition-colors"
                    >
                      Política de Privacidade
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Mobile Bottom Navigation Bar (<= 15% viewport height) */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 grid grid-cols-5 h-16 bg-[#081224]/95 backdrop-blur-md border-t border-[#122544]">
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-1 text-[10px] font-medium ${
                active ? 'text-[#F97316]' : 'text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals */}
      {selectedMovie && (
        <MovieDetailModal
          movie={selectedMovie}
          isFavorited={isFavorited('movie', selectedMovie.id)}
          resumeSeconds={getMovieResume(selectedMovie.id)}
          onClose={() => setSelectedMovie(null)}
          onPlay={(m, resumeSec) => authorizeAndPlay('movie', m.id, { resumeSeconds: resumeSec })}
          onPlayTrailer={
            selectedMovie.trailer_url
              ? (m) => {
                  setSelectedMovie(null);
                  setPlayerMedia({
                    itemType: 'movie',
                    itemId: m.id,
                    title: `${m.title} — Trailer`,
                    subtitle: `${m.genre} · ${m.release_year}`,
                    streamUrl: m.trailer_url,
                    posterUrl: m.poster_url,
                  });
                }
              : undefined
          }
          onToggleFavorite={(t, id) => handleToggleFavorite(t, id)}
        />
      )}

      {selectedSeries && (
        <SeriesDetailModal
          series={selectedSeries}
          isFavorited={isFavorited('series', selectedSeries.id)}
          history={history}
          onClose={() => setSelectedSeries(null)}
          onPlayEpisode={(ser, ep, resumeSec) => playSeriesEpisode(ser, ep, resumeSec)}
          onToggleFavorite={(t, id) => handleToggleFavorite(t, id)}
        />
      )}

      {playerMedia && (
        <HlsPlayerModal
          media={playerMedia}
          onClose={() => setPlayerMedia(null)}
          onSelectChannel={(ch) =>
            authorizeAndPlay('channel', ch.id, {
              channelList: playerMedia.channelList || channels,
            })
          }
          onSaveProgress={handleSaveProgress}
        />
      )}

      {channelUnlockPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-[#0A162B] border border-[#1E3B68] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#132C54] border border-[#224A87] text-[#F97316] shrink-0">
                  <Lock className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Canal Adulto (+18)
                  </h3>
                  <p className="text-xs text-slate-400 truncate max-w-[260px]">
                    {channelUnlockPrompt.channel.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setChannelUnlockPrompt(null);
                  setChannelPinInput('');
                  setChannelPinError(null);
                }}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed mb-4">
              Este canal é protegido por controle parental. Digite a senha configurada pelo administrador para liberar a reprodução.
            </p>

            {channelPinError && (
              <div className="mb-3 rounded-lg bg-red-950/60 border border-red-700/60 px-3 py-2.5 text-xs text-red-200">
                {channelPinError}
              </div>
            )}

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!channelPinInput.trim()) return;
                setUnlockingChannel(true);
                setChannelPinError(null);
                try {
                  const ok = await authorizeAndPlay(
                    'channel',
                    channelUnlockPrompt.channel.id,
                    channelUnlockPrompt.extra,
                    channelPinInput.trim()
                  );
                  if (ok) {
                    setChannelUnlockPrompt(null);
                    setChannelPinInput('');
                    setChannelPinError(null);
                  }
                } finally {
                  setUnlockingChannel(false);
                }
              }}
              className="flex flex-col gap-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5" htmlFor="adult-channel-pin">
                  Senha de acesso do canal
                </label>
                <input
                  id="adult-channel-pin"
                  type="password"
                  autoFocus
                  required
                  value={channelPinInput}
                  onChange={(e) => setChannelPinInput(e.target.value)}
                  placeholder="Digite a senha"
                  className="w-full rounded-lg bg-[#060D1A] border border-[#1E3B68] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-[#F97316] focus:outline-none"
                />
              </div>

              <div className="mt-1 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setChannelUnlockPrompt(null);
                    setChannelPinInput('');
                    setChannelPinError(null);
                  }}
                  className="rounded-lg bg-[#13294B] px-4 py-2.5 text-xs font-medium text-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={unlockingChannel}
                  className="rounded-lg bg-[#F97316] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#EA580C] disabled:opacity-60"
                >
                  {unlockingChannel ? 'Verificando...' : 'Desbloquear e Assistir'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showLearnMoreModal && <LearnMoreModal onClose={() => setShowLearnMoreModal(false)} />}
      {showPrivacyModal && <PrivacyPolicyModal onClose={() => setShowPrivacyModal(false)} />}
      {showTermsModal && <TermsOfUseModal onClose={() => setShowTermsModal(false)} />}
    </div>
  );
};
