import React from 'react';

const I = (d, { fill = false, sw = 1.5 } = {}) => function Icon({ size = 20, className = '', ...p }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={`icon ${className}`} aria-hidden="true"
      fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" {...p}>
      {d}
    </svg>
  );
};

export const IconSearch = I(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>);
export const IconBag = I(<><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></>);
export const IconUser = I(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>);
export const IconHeart = I(<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9Z" />);
export const IconHeartFill = I(<path d="M12 20s-7-4.4-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.6-9 9-9 9Z" />, { fill: true });
export const IconMenu = I(<><path d="M3 7h18M3 12h18M3 17h18" /></>);
export const IconClose = I(<><path d="M6 6l12 12M18 6 6 18" /></>);
export const IconArrow = I(<><path d="M5 12h14M13 6l6 6-6 6" /></>);
export const IconBack = I(<><path d="M19 12H5M11 6l-6 6 6 6" /></>);
export const IconQr = I(<><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM18 18h3v3h-3zM14 20h2M20 14v2" /></>);
export const IconCamera = I(<><path d="M4 7h3l2-3h6l2 3h3v13H4V7Z" /><circle cx="12" cy="13" r="4" /></>);
export const IconSwitch = I(<><path d="M4 9h13l-3-3M20 15H7l3 3" /></>);
export const IconSpark = I(<><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></>);
export const IconFilter = I(<><path d="M4 6h16M7 12h10M10 18h4" /></>);
export const IconPlus = I(<path d="M12 5v14M5 12h14" />);
export const IconMinus = I(<path d="M5 12h14" />);
export const IconTrash = I(<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /></>);
export const IconCheck = I(<path d="m5 12 5 5 9-10" />);
export const IconGlobe = I(<><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>);
export const IconDownload = I(<><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></>);
export const IconBody = I(<><circle cx="12" cy="4.5" r="2" /><path d="M12 7v7M7 9h10M12 14l-3 7M12 14l3 7" /></>);
export const IconTruck = I(<><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="2" /><circle cx="17" cy="18" r="2" /></>);
export const IconShield = I(<path d="M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z" />);
export const IconEdit = I(<><path d="M4 20h4L19 9l-4-4L4 16v4Z" /></>);
export const IconImage = I(<><rect x="3" y="4" width="18" height="16" /><circle cx="9" cy="10" r="2" /><path d="m21 17-5-5-9 8" /></>);
