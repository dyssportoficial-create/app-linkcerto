import { Bookmark, BookmarkCheck, Film, Play, X } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import type { Movie } from '../types';

interface MovieDetailModalProps {
  movie: Movie;
  isFavorited: boolean;
  resumeSeconds?: number;
  onClose: () => void;
  onPlay: (movie: Movie, resumeSeconds: number) => void;
  onPlayTrailer?: (movie: Movie) => void;
  onToggleFavorite: (itemType: 'movie', itemId: string) => void;
}

export const MovieDetailModal: React.FC<MovieDetailModalProps> = ({
  movie,
  isFavorited,
  resumeSeconds = 0,
  onClose,
  onPlay,
  onPlayTrailer,
  onToggleFavorite,
}) => {
  const [bannerErr, setBannerErr] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const heroImg = !bannerErr ? movie.banner_url || movie.poster_url : '';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4 sm:p-6 backdrop-blur-sm">
      <div className="relative w-full max-w-4xl overflow-hidden rounded-2xl bg-[#0A162B] border border-[#1E3A66] shadow-2xl max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar detalhes"
          className="absolute top-4 right-4 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-[#060D1A]/85 border border-[#1E3B68] text-white hover:border-[#F97316]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="relative h-64 sm:h-80 w-full bg-[#060D1A]">
          {heroImg ? (
            <img
              src={heroImg}
              alt={movie.title}
              referrerPolicy="no-referrer"
              onError={() => setBannerErr(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#0F2749] to-[#060D1A]">
              <Film className="h-14 w-14 text-[#F97316]" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0A162B] via-[#0A162B]/60 to-transparent" />
        </div>

        <div className="relative -mt-20 px-6 pb-8 sm:px-8">
          <div className="flex flex-col gap-2">
            <h2 className="font-display text-2xl sm:text-4xl font-bold text-white" style={{ textWrap: 'balance' }}>
              {movie.title}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-300">
              <span>{movie.genre}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{movie.release_year}</span>
              <span aria-hidden="true">·</span>
              <span>{movie.rating}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">{movie.duration_minutes} min</span>
            </div>
          </div>

          <p className="mt-4 text-sm sm:text-base leading-relaxed text-slate-300 max-w-3xl">
            {movie.description || 'Sinopse indisponível para este título.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => onPlay(movie, resumeSeconds)}
              className="flex items-center gap-2 rounded-lg bg-[#F97316] px-6 py-3 text-sm font-semibold text-white hover:bg-[#EA580C] transition-colors"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>
                {resumeSeconds > 15
                  ? `Continuar (${Math.floor(resumeSeconds / 60)} min)`
                  : 'Assistir Filme'}
              </span>
            </button>

            {movie.trailer_url && onPlayTrailer && (
              <button
                type="button"
                data-tv-focusable="true"
                onClick={() => onPlayTrailer(movie)}
                className="flex items-center gap-2 rounded-lg bg-[#13294B] border border-[#23457A] px-5 py-3 text-sm font-medium text-slate-100 hover:border-[#F97316] transition-colors"
              >
                <Film className="h-4 w-4 text-[#F97316]" />
                <span>Ver Trailer</span>
              </button>
            )}

            <button
              type="button"
              data-tv-focusable="true"
              onClick={() => onToggleFavorite('movie', movie.id)}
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
        </div>
      </div>
    </div>
  );
};
