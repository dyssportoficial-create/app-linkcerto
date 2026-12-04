import { Bookmark, BookmarkCheck, Play, Tv, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { Episode, Series, WatchHistoryItem } from '../types';

interface SeriesDetailModalProps {
  series: Series;
  isFavorited: boolean;
  history: WatchHistoryItem[];
  onClose: () => void;
  onPlayEpisode: (series: Series, episode: Episode, resumeSeconds: number) => void;
  onToggleFavorite: (itemType: 'series', itemId: string) => void;
}

export const SeriesDetailModal: React.FC<SeriesDetailModalProps> = ({
  series,
  isFavorited,
  history,
  onClose,
  onPlayEpisode,
  onToggleFavorite,
}) => {
  const seasons = series.seasons || [];
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(seasons[0]?.id || '');
  const [bannerErr, setBannerErr] = useState(false);

  useEffect(() => {
    if (seasons.length > 0 && !seasons.some((s) => s.id === selectedSeasonId)) {
      setSelectedSeasonId(seasons[0].id);
    }
  }, [seasons, selectedSeasonId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeSeason = seasons.find((s) => s.id === selectedSeasonId) || seasons[0];
  const heroImg = !bannerErr ? series.banner_url || series.poster_url : '';

  const findResumeForEpisode = (epId: string): WatchHistoryItem | undefined =>
    history.find((h) => h.item_type === 'episode' && h.item_id === epId);

  // Pick last watched episode or first episode of season 1
  const allEpisodes = seasons.flatMap((s) => s.episodes);
  const lastWatched = history.find(
    (h) => h.item_type === 'episode' && allEpisodes.some((ep) => ep.id === h.item_id)
  );
  const primaryEpisode =
    (lastWatched && allEpisodes.find((ep) => ep.id === lastWatched.item_id)) || allEpisodes[0];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 sm:p-6 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl overflow-hidden rounded-2xl bg-[#0A162B] border border-[#1E3A66] shadow-2xl max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar série"
          className="absolute top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-[#060D1A]/85 border border-[#1E3B68] text-white hover:border-[#F97316]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="relative h-56 sm:h-72 w-full bg-[#060D1A]">
          {heroImg ? (
            <img
              src={heroImg}
              alt={series.title}
              referrerPolicy="no-referrer"
              onError={() => setBannerErr(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0F2749] to-[#060D1A]">
              <Tv className="h-14 w-14 text-[#F97316]" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A162B] via-[#0A162B]/65 to-transparent" />
        </div>

        <div className="relative -mt-16 px-6 pb-8 sm:px-8">
          <h2 className="font-display text-2xl sm:text-4xl font-bold text-white" style={{ textWrap: 'balance' }}>
            {series.title}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-300">
            <span>{series.genre}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{series.release_year}</span>
            <span aria-hidden="true">·</span>
            <span>{series.rating}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">{seasons.length} temporada(s)</span>
          </div>

          <p className="mt-3 text-sm sm:text-base leading-relaxed text-slate-300 max-w-3xl">
            {series.description || 'Sinopse indisponível.'}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            {primaryEpisode && (
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() =>
                  onPlayEpisode(
                    series,
                    primaryEpisode,
                    lastWatched && lastWatched.item_id === primaryEpisode.id && !lastWatched.completed
                      ? lastWatched.progress_seconds
                      : 0
                  )
                }
                className="flex items-center gap-2 rounded-lg bg-[#F97316] px-6 py-3 text-sm font-semibold text-white hover:bg-[#EA580C] transition-colors"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>
                  {lastWatched && !lastWatched.completed
                    ? `Continuar Ep. ${primaryEpisode.episode_number}`
                    : `Assistir Ep. ${primaryEpisode.episode_number}`}
                </span>
              </button>
            )}

            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => onToggleFavorite('series', series.id)}
              className="flex items-center gap-2 rounded-lg bg-[#0F213E] border border-[#1E3B68] px-5 py-3 text-sm font-medium text-slate-200 hover:border-[#F97316] transition-colors"
            >
              {isFavorited ? (
                <>
                  <BookmarkCheck className="h-4 w-4 text-[#F97316]" />
                  <span>Nos Favoritos</span>
                </>
              ) : (
                <>
                  <Bookmark className="h-4 w-4" />
                  <span>Favoritar</span>
                </>
              )}
            </button>
          </div>

          {/* Seasons Selector */}
          {seasons.length > 0 && (
            <div className="mt-8 border-t border-[#172C4D] pt-6">
              <div className="flex flex-wrap items-center gap-2 mb-5">
                {seasons.map((season) => (
                  <button
                    key={season.id}
                    type="button"
                    onClick={() => setSelectedSeasonId(season.id)}
                    className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                      season.id === activeSeason?.id
                        ? 'bg-[#F97316] text-white'
                        : 'bg-[#0F213E] text-slate-300 hover:bg-[#16305B]'
                    }`}
                  >
                    {season.title}
                  </button>
                ))}
              </div>

              <div className="flex flex-col gap-2.5">
                {activeSeason?.episodes.length ? (
                  activeSeason.episodes.map((ep) => {
                    const prog = findResumeForEpisode(ep.id);
                    const pct =
                      prog && prog.duration_seconds > 0
                        ? Math.round((prog.progress_seconds / prog.duration_seconds) * 100)
                        : 0;
                    return (
                      <button
                        key={ep.id}
                        type="button"
                        data-tv-focusable="true"
                        onClick={() =>
                          onPlayEpisode(series, ep, prog && !prog.completed ? prog.progress_seconds : 0)
                        }
                        className="group flex items-center justify-between gap-4 rounded-xl bg-[#0E1E38] border border-[#193259] p-4 text-left hover:border-[#F97316] transition-colors"
                      >
                        <div className="flex items-start gap-4 min-w-0">
                          <span className="font-mono-tabular flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#13294B] text-sm font-bold text-[#F97316]">
                            {String(ep.episode_number).padStart(2, '0')}
                          </span>
                          <div className="min-w-0">
                            <h4 className="font-display text-sm font-semibold text-white group-hover:text-[#F97316] truncate">
                              {ep.title}
                            </h4>
                            <p className="mt-1 text-xs text-slate-400 line-clamp-2">
                              {ep.description || 'Sem descrição cadastrada.'}
                            </p>
                            {pct > 0 && (
                              <div className="mt-2 h-1 w-32 rounded-full bg-slate-800 overflow-hidden">
                                <div className="h-full bg-[#F97316]" style={{ width: `${Math.min(100, pct)}%` }} />
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="font-mono-tabular text-xs text-slate-400">
                            {ep.duration_minutes} min
                          </span>
                          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F97316] text-white">
                            <Play className="h-4 w-4 fill-current ml-0.5" />
                          </span>
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <p className="text-sm text-slate-400 py-4">
                    Nenhum episódio cadastrado nesta temporada.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
