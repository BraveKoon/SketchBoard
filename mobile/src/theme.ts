// Claude-inspired palette: warm beige surfaces, white cards, orange accent.
export const colors = {
  bg: '#F4F1EA',
  surface: '#FFFFFF',
  sunken: '#EAE4D6',
  border: '#E0D8C7',
  text: '#2B2623',
  sub: '#7A7066',
  accent: '#D97757',
  accentPress: '#C5623F',
  accentSoft: '#F8E6DD',
  danger: '#B3261E',
  overlay: 'rgba(43,38,35,0.45)',
} as const;

export const radius = { sm: 10, md: 14, lg: 22, pill: 999 } as const;

export const shadow = {
  shadowColor: '#3C2814',
  shadowOpacity: 0.1,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 3,
} as const;
