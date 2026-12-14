// The "You're all set" screen, shown for a moment once the customer's number has been confirmed, before the
// chat opens. It fills the whole screen (no header): a green scalloped badge with a tick, a heading and a line.

// A circle whose edge ripples 12 times, drawn as one closed path.
const BADGE_PATH = (() => {
  const points: string[] = [];
  const steps = 144;
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const radius = 42 + 3.5 * Math.cos(12 * angle);
    points.push(`${(50 + radius * Math.cos(angle)).toFixed(2)} ${(50 + radius * Math.sin(angle)).toFixed(2)}`);
  }
  return `M${points.join("L")}Z`;
})();

export function AllSet() {
  return (
    <div role="status" className="flex flex-1 flex-col items-center justify-center px-8 text-center">
      <svg viewBox="0 0 100 100" className="all-set-badge h-28 w-28" aria-hidden>
        <defs>
          <linearGradient id="all-set-green" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#22c55e" />
            <stop offset="1" stopColor="#0a8a43" />
          </linearGradient>
        </defs>
        <path d={BADGE_PATH} fill="url(#all-set-green)" />
        <path
          d="M32 51 45 64 69 38"
          fill="none"
          stroke="#ffffff"
          strokeWidth="8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <h1 className="mt-6 font-[family-name:var(--font-heading)] text-2xl font-semibold text-[#0b1a6b]">
        You&apos;re all set
      </h1>
      <p className="mt-1.5 text-sm text-wa-text">Your details have been securely confirmed!</p>
    </div>
  );
}
