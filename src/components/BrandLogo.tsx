export interface BrandMarkProps {
  className?: string
  title?: string
  variant?: 'dark' | 'gold'
}

/**
 * Architectural front-elevation BusBase emblem.
 * - 'gold' variant: warm amber-gold badge (#dfb032) with deep forest-pine mark (#0d2621), for dark sidebar headers.
 * - 'dark' variant: deep forest-pine badge (#0d2621) with crisp white (#ffffff) and gold (#dfb032) accents.
 */
export function BrandMark({
  className = 'h-8 w-8',
  title = 'BusBase logo',
  variant = 'dark',
}: BrandMarkProps) {
  const isGold = variant === 'gold'
  const bg = isGold ? '#dfb032' : '#0d2621'
  const border = isGold ? '#f1ca5a' : '#1e483f'
  const body = isGold ? '#0d2621' : '#ffffff'
  const glass = isGold ? '#dfb032' : '#0d2621'
  const accent = isGold ? '#ffffff' : '#dfb032'

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={title}
      className={className}
    >
      <rect width="64" height="64" rx="14" fill={bg} />
      <rect x="3" y="3" width="58" height="58" rx="11" stroke={border} strokeWidth="1.2" />

      {/* Wheel stance */}
      <rect x="18" y="45.5" width="5.5" height="6" rx="1.4" fill={body} />
      <rect x="40.5" y="45.5" width="5.5" height="6" rx="1.4" fill={body} />

      {/* Aerodynamic side mirrors */}
      <path d="M16.2 21.5L12.2 22.8V29.2H14.2V24L16.2 23.4V21.5Z" fill={body} />
      <path d="M47.8 21.5L51.8 22.8V29.2H49.8V24L47.8 23.4V21.5Z" fill={body} />

      {/* Modern coach body with tapered greenhouse */}
      <path
        d="M20 12.5H44C46.5 12.5 47.8 14 48.2 16.5L48.8 24V44.5C48.8 45.6 47.9 46.5 46.8 46.5H17.2C16.1 46.5 15.2 45.6 15.2 44.5V24L15.8 16.5C16.2 14 17.5 12.5 20 12.5Z"
        fill={body}
      />

      {/* Route display bar */}
      <rect x="24" y="14.8" width="16" height="2.2" rx="1.1" fill={accent} />

      {/* Split panoramic windshield */}
      <rect x="18.2" y="19.2" width="12.8" height="14" rx="1.6" fill={glass} />
      <rect x="33" y="19.2" width="12.8" height="14" rx="1.6" fill={glass} />

      {/* Sleek LED headlamps & graduated intake louvers */}
      <rect x="18.2" y="37.2" width="6.5" height="2.2" rx="1.1" fill={accent} />
      <rect x="39.3" y="37.2" width="6.5" height="2.2" rx="1.1" fill={accent} />
      <rect x="27.5" y="36.6" width="9" height="1" rx="0.5" fill={glass} />
      <rect x="27.5" y="38.5" width="9" height="1" rx="0.5" fill={glass} />
      <rect x="28.5" y="40.4" width="7" height="1" rx="0.5" fill={glass} />

      {/* Bumper separation line */}
      <rect x="15.2" y="43.4" width="33.6" height="1.1" fill={glass} />
    </svg>
  )
}
