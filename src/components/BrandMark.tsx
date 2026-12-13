interface BrandMarkProps {
  size?: number;
}

export function BrandMark({ size = 40 }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <linearGradient id="fc-hex" x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E2028" />
          <stop offset="100%" stopColor="#0C0D12" />
        </linearGradient>
        <linearGradient id="fc-flame-outer" x1="24" y1="10" x2="24" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBBF24" />
          <stop offset="55%" stopColor="#F97316" />
          <stop offset="100%" stopColor="#C2410C" />
        </linearGradient>
        <linearGradient id="fc-flame-inner" x1="24" y1="19" x2="24" y2="36" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FEF3C7" />
          <stop offset="100%" stopColor="#FB923C" />
        </linearGradient>
      </defs>
      <path
        d="M24 3L42.1865 13.5V34.5L24 45L5.81347 34.5V13.5L24 3Z"
        fill="url(#fc-hex)"
        stroke="rgba(255,255,255,0.14)"
        strokeWidth="1.25"
      />
      <path
        d="M24.8 11.2C24.8 11.2 33 17.6 33 25.4C33 31.1 28.9 35.6 24 35.6C19.1 35.6 15 31.4 15 25.9C15 21.8 17.5 18.6 19.3 16.9C19.3 19.2 20.5 20.5 21.8 20.9C21.1 17.3 22.8 13.7 24.8 11.2Z"
        fill="url(#fc-flame-outer)"
      />
      <path
        d="M24.2 21.5C24.2 21.5 28.2 24.6 28.2 28.5C28.2 31.3 26.3 33.4 24 33.4C21.7 33.4 19.8 31.3 19.8 28.6C19.8 26.2 21.5 24.1 24.2 21.5Z"
        fill="url(#fc-flame-inner)"
      />
    </svg>
  );
}
