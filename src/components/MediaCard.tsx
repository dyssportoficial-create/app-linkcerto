import React, { useState } from 'react';
import { Film, Play, Tv } from 'lucide-react';

interface MediaCardProps {
  title: string;
  meta: string;
  imageUrl?: string;
  aspect?: 'poster' | 'landscape';
  progressPercent?: number;
  isLive?: boolean;
  onClick: () => void;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  title,
  meta,
  imageUrl,
  aspect = 'poster',
  progressPercent,
  isLive = false,
  onClick,
}) => {
  const [imgError, setImgError] = useState(false);
  const showImage = Boolean(imageUrl && !imgError);

  return (
    <button
      type="button"
      data-tv-focusable="true"
      onClick={onClick}
      className="group relative flex flex-col text-left rounded-xl bg-[#0B172C] border border-[#172C4D] overflow-hidden transition-transform duration-200 hover:-translate-y-1 focus:scale-[1.03] focus:border-[#F97316] focus:outline-none"
    >
      <div
        className={`relative w-full overflow-hidden bg-gradient-to-br from-[#0E2242] via-[#081326] to-[#050B16] ${
          aspect === 'poster' ? 'aspect-[3/4]' : 'aspect-video'
        }`}
      >
        {showImage ? (
          <img
            src={imageUrl}
            alt={title}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center p-4 text-center">
            <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-xl bg-[#112A4F] border border-[#1E447A] text-[#F97316]">
              {isLive ? <Tv className="h-6 w-6" /> : <Film className="h-6 w-6" />}
            </div>
            <span className="font-display text-sm font-semibold text-slate-200 line-clamp-2">
              {title}
            </span>
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-[#060D1A]/90 via-transparent to-transparent opacity-80 transition-opacity group-hover:opacity-100" />

        <div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus:opacity-100">
          <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[#F97316] text-white shadow-lg">
            <Play className="h-5 w-5 fill-current ml-0.5" />
          </span>
        </div>

        {typeof progressPercent === 'number' && progressPercent > 0 && (
          <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-800">
            <div
              className="h-full bg-[#F97316]"
              style={{ width: `${Math.min(100, Math.max(4, progressPercent))}%` }}
            />
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1 p-3">
        <h3 className="font-display text-sm font-semibold text-slate-100 truncate">
          {title}
        </h3>
        <p className="text-xs text-slate-400 truncate">
          {meta}
        </p>
      </div>
    </button>
  );
};
