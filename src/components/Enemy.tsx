import { ENEMY_FAMILY, type Topic } from '../game/balance'

// Original SVG silhouettes, one family per topic.
export function EnemyArt({ topic, scars = 0, size = 120 }: { topic: Topic; scars?: number; size?: number }) {
  const c = ENEMY_FAMILY[topic].color
  const eye = <circle cx="50" cy="46" r="5" fill="#0b0f14" />
  const shapes: Record<Topic, React.ReactNode> = {
    kinematics: <path d="M15 75 Q50 15 85 75 L70 75 Q50 40 30 75 Z" fill={c} />,
    statics: <rect x="28" y="18" width="44" height="64" rx="4" fill={c} />,
    newton: <path d="M20 50 L62 28 L62 42 L84 42 L84 58 L62 58 L62 72 Z" fill={c} />,
    momentum: (
      <>
        <circle cx="36" cy="52" r="20" fill={c} />
        <circle cx="68" cy="52" r="14" fill={c} opacity="0.65" />
      </>
    ),
    energy: (
      <>
        <circle cx="50" cy="50" r="26" fill={c} />
        <circle cx="50" cy="50" r="13" fill="#0b0f14" opacity="0.35" />
      </>
    ),
    rotation: (
      <g fill={c}>
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <rect key={a} x="46" y="12" width="8" height="30" rx="3" transform={`rotate(${a} 50 50)`} />
        ))}
        <circle cx="50" cy="50" r="11" />
      </g>
    ),
    oscillations: <path d="M50 12 L74 72 A26 26 0 0 1 26 72 Z" fill={c} />,
    orbits: (
      <>
        <circle cx="50" cy="50" r="14" fill={c} />
        <ellipse cx="50" cy="50" rx="40" ry="15" fill="none" stroke={c} strokeWidth="4" transform="rotate(-18 50 50)" />
        <circle cx="86" cy="38" r="6" fill={c} />
      </>
    ),
    fluids: <path d="M14 62 Q32 44 50 62 T86 62 L86 84 L14 84 Z" fill={c} />,
    data: (
      <g fill={c}>
        <rect x="24" y="26" width="20" height="20" />
        <rect x="52" y="20" width="14" height="14" opacity="0.7" />
        <rect x="44" y="48" width="26" height="26" opacity="0.85" />
        <rect x="20" y="58" width="12" height="12" opacity="0.6" />
      </g>
    ),
  }
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={ENEMY_FAMILY[topic].name}>
      {shapes[topic]}
      {eye}
      {Array.from({ length: Math.min(scars, 5) }).map((_, i) => (
        <line key={i} x1={30 + i * 9} y1="66" x2={36 + i * 9} y2="80" stroke="#ef4444" strokeWidth="2.5" />
      ))}
    </svg>
  )
}
