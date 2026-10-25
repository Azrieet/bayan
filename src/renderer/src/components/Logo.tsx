import { cx } from './ui'

// Bayan brand mark: a chip with a four-point spark. Geometry mirrors resources/logo.svg.
export const BRAND = { sky: '#6CC5FF', navy: '#0A1F3A', white: '#FFFFFF' }

const PINS = [42.3, 50, 57.7]
const STAR = 'M50 40.2 Q51.2 48.8 59.8 50 Q51.2 51.2 50 59.8 Q48.8 51.2 40.2 50 Q48.8 48.8 50 40.2 Z'

function Chip({ chip, star }: { chip: string; star: string }) {
  return (
    <>
      {PINS.map((p) => (
        <g key={p} fill={chip}>
          <rect x={p - 1.6} y={25.3} width={3.2} height={8.4} rx={1.6} />
          <rect x={p - 1.6} y={66.3} width={3.2} height={8.4} rx={1.6} />
          <rect x={25.3} y={p - 1.6} width={8.4} height={3.2} rx={1.6} />
          <rect x={66.3} y={p - 1.6} width={8.4} height={3.2} rx={1.6} />
        </g>
      ))}
      <rect x={34.4} y={34.4} width={31.2} height={31.2} rx={7.2} fill={chip} />
      <path d={STAR} fill={star} />
    </>
  )
}

/** App icon: navy chip on a sky-blue rounded tile. */
export function Logo({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <rect width="100" height="100" rx="22" fill={BRAND.sky} />
      <Chip chip={BRAND.navy} star={BRAND.sky} />
    </svg>
  )
}

/** The chip without its tile, for dark backgrounds: sky-blue chip with a navy spark. */
export function LogoMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="22 22 56 56" aria-hidden="true" className={className}>
      <Chip chip={BRAND.sky} star={BRAND.navy} />
    </svg>
  )
}

/** "Bayan | بيان" lockup used in the title bar and on the welcome screen. */
export function Wordmark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span dir="ltr" className={cx('inline-flex items-center', className)} style={{ gap: size * 0.45 }}>
      <Logo size={size} />
      <span className="font-semibold tracking-tight text-fg" style={{ fontSize: size * 0.68, fontFamily: 'Inter, sans-serif' }}>
        Bayan
      </span>
      <span className="bg-line-strong" style={{ width: 1, height: size * 0.62 }} />
      <span className="font-semibold text-fg" style={{ fontSize: size * 0.72, fontFamily: "'IBM Plex Sans Arabic', sans-serif" }}>
        بيان
      </span>
    </span>
  )
}
