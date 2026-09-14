/** Kleine inline-iconen (streek volgt de tekstkleur, schaalt met de knop). */
const basis = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function Svg({ children, size = 20 }: { children: React.ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" {...basis} aria-hidden="true">
      {children}
    </svg>
  );
}

export const IcoonHulp = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="M12 3a6 6 0 0 0-6 6c0 2 1 3 1 4h10c0-1 1-2 1-4a6 6 0 0 0-6-6Z" />
    <path d="M9 17h6M10 20h4" />
  </Svg>
);
export const IcoonScherm = ({ size = 20 }) => (
  <Svg size={size}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8 20h8M12 16v4" />
  </Svg>
);
export const IcoonPraat = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z" />
    <path d="M9 11h6M9 14h4" />
  </Svg>
);
export const IcoonBericht = ({ size = 20 }) => (
  <Svg size={size}>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </Svg>
);
export const IcoonTerug = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="m14 6-6 6 6 6" />
  </Svg>
);
export const IcoonMicrofoon = ({ size = 20 }) => (
  <Svg size={size}>
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </Svg>
);
export const IcoonVerstuur = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="M12 19V5M6 11l6-6 6 6" />
  </Svg>
);
export const IcoonLuidspreker = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="M11 5 6 9H3v6h3l5 4V5Z" />
    <path d="M15.5 9a4 4 0 0 1 0 6" />
  </Svg>
);
export const IcoonPlus = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const IcoonComputer = ({ size = 20 }) => (
  <Svg size={size}>
    <rect x="2" y="5" width="20" height="11" rx="2" />
    <path d="M2 19h20" />
  </Svg>
);
export const IcoonKruis = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Svg>
);
export const IcoonVink = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="m5 13 4 4 10-10" />
  </Svg>
);
export const IcoonUit = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3" />
    <path d="m15 8 4 4-4 4M19 12H9" />
  </Svg>
);
export const IcoonHart = ({ size = 20 }) => (
  <Svg size={size}>
    <path d="M12 20c-5-3.4-8-6.6-8-10a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 3.4-3 6.6-8 10Z" />
  </Svg>
);
