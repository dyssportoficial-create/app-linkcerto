import React from 'react';

interface BrandMarkProps {
  compact?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center gap-3 select-none whitespace-nowrap shrink-0">
      <svg
        width={compact ? 32 : 38}
        height={compact ? 32 : 38}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect x="2" y="4" width="36" height="28" rx="7" fill="#0F2749" stroke="#1E4B8F" strokeWidth="2" />
        <path d="M16 12.5L27 18L16 23.5V12.5Z" fill="#F97316" />
        <path d="M13 36H27" stroke="#3B82F6" strokeWidth="2.5" strokeLinecap="round" />
        <path d="M20 32V36" stroke="#1E4B8F" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <div className="flex items-baseline gap-1.5">
        <span className="font-display text-lg font-extrabold tracking-tight text-white">
          LINKCERTO
        </span>
        <span className="font-display text-sm font-bold tracking-wide text-[#F97316]">
          TV HD
        </span>
      </div>
    </div>
  );
};
