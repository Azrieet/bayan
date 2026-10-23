/** The Bayan mark: the Arabic letter ب drawn as a single stroke with its dot. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="bayan-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="1" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" rx="26" fill="url(#bayan-g)" />
      <path d="M22 38 Q22 62 50 62 Q78 62 78 38" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" />
      <circle cx="50" cy="78" r="6.5" fill="#fff" />
    </svg>
  )
}
