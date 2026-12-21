import React from 'react';

interface BrandMarkProps {
  compact?: boolean;
}

export const BrandMark: React.FC<BrandMarkProps> = ({ compact = false }) => {
  return (
    <div className="flex items-center select-none whitespace-nowrap shrink-0">
      <img
        src="/assets/aistudio/f2ba5319-d157-486e-8e69-898e6a9020e3_561a6efd.png"
        alt="LINKCERTO HD"
        referrerPolicy="no-referrer"
        className={
          compact
            ? 'h-9 w-auto max-w-[140px] object-contain'
            : 'h-12 w-auto max-w-[180px] object-contain'
        }
      />
    </div>
  );
};
