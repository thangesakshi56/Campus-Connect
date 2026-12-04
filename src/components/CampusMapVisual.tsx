import React, { useState } from 'react';
import { MapPin } from 'lucide-react';
import campusMapImg from '../assets/images/campus_map_preview_1796288565859.jpg';

interface CampusMapVisualProps {
  startPoint?: { code: string; name: string; map_x: number; map_y: number } | null;
  destination?: { code: string; name: string; map_x: number; map_y: number } | null;
  heightClass?: string;
  alt: string;
}

export function CampusMapVisual({
  startPoint,
  destination,
  heightClass = 'h-56',
  alt,
}: CampusMapVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div className={`relative w-full ${heightClass} bg-light-surface-container-low overflow-hidden select-none`}>
      {!imgFailed ? (
        <img
          src={campusMapImg}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-light-surface-container-low">
          <MapPin className="w-8 h-8 text-light-primary mb-2" aria-hidden="true" />
          <p className="text-[14px] font-medium text-light-on-surface">
            Static campus map preview unavailable
          </p>
          <p className="text-[12px] text-light-on-surface-variant mt-1">
            Step-by-step text directions remain fully available.
          </p>
        </div>
      )}

      {!imgFailed && startPoint && destination && (
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          {/* Route connector line */}
          <line
            x1={startPoint.map_x}
            y1={startPoint.map_y}
            x2={destination.map_x}
            y2={destination.map_y}
            stroke="#00494E"
            strokeWidth="1.2"
            strokeDasharray="2.2 1.6"
          />
          {/* Start marker */}
          <circle
            cx={startPoint.map_x}
            cy={startPoint.map_y}
            r="2.4"
            fill="#FFFFFF"
            stroke="#00494E"
            strokeWidth="1.2"
          />
          {/* Destination marker */}
          <circle
            cx={destination.map_x}
            cy={destination.map_y}
            r="2.8"
            fill="#E07A5F"
            stroke="#FFFFFF"
            strokeWidth="1.0"
          />
        </svg>
      )}

      {!imgFailed && startPoint && destination && (
        <div className="absolute bottom-2.5 left-2.5 right-2.5 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <span className="px-2.5 py-1 rounded-sm bg-light-surface-container-lowest/95 border border-light-outline-variant text-[11px] font-mono text-light-on-surface">
            Start: {startPoint.code}
          </span>
          <span className="px-2.5 py-1 rounded-sm bg-light-primary/95 text-light-on-primary text-[11px] font-mono">
            Dest: {destination.code}
          </span>
        </div>
      )}
    </div>
  );
}
