import { AirVent, Cpu, Droplets, Flame, Laptop, Microwave, Recycle, Refrigerator, Smartphone, Tv, WashingMachine, Zap } from 'lucide-react'
import type { ReactNode } from 'react'

/** Our own drawings (no stock photos, nothing to license). Replace them with photos in /public if you have your own. */

export function Logo({ light }: { light?: boolean }) {
  return (
    <>
      <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
        <rect width="32" height="32" rx="9" fill={light ? '#4ade80' : '#14532d'} />
        <path
          d="M10.5 12.5a7 7 0 0 1 12-1.2M21.5 19.5a7 7 0 0 1-12 1.2"
          fill="none"
          stroke={light ? '#14532d' : '#fff'}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="m23 7.5.2 4.6-4.5-.6M9 24.5l-.2-4.6 4.5.6"
          fill="none"
          stroke={light ? '#14532d' : '#fff'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span>
        ReCycle<b>X</b>
      </span>
    </>
  )
}

const ICON_BY_CATEGORY: Record<string, typeof Tv> = {
  'Air Conditioner': AirVent,
  Refrigerator,
  'Washing Machine': WashingMachine,
  Television: Tv,
  Microwave,
  Laptop,
  'Desktop Computer': Cpu,
  'Mobile Phone': Smartphone,
  'Water Purifier': Droplets,
  Geyser: Flame,
}
export const ApplianceIcon = ({ category, size = 22 }: { category: string; size?: number }) => {
  const Icon = ICON_BY_CATEGORY[category] ?? Zap
  return <Icon size={size} aria-hidden="true" />
}

function Arc({
  cx,
  cy,
  r,
  from,
  to,
  color,
  w = 8,
}: {
  cx: number
  cy: number
  r: number
  from: number
  to: number
  color: string
  w?: number
}) {
  const p = (a: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)]
  const [x0, y0] = p(from)
  const [x1, y1] = p(to)
  const tip = (to * Math.PI) / 180
  const t = [x1 + 16 * -Math.sin(tip), y1 + 16 * Math.cos(tip)] // tangent direction
  const n = [Math.cos(tip), Math.sin(tip)]
  const head = `${t[0]},${t[1]} ${x1 + n[0] * 12},${y1 + n[1] * 12} ${x1 - n[0] * 12},${y1 - n[1] * 12}`
  return (
    <g>
      <path d={`M${x0} ${y0} A${r} ${r} 0 0 1 ${x1} ${y1}`} fill="none" stroke={color} strokeWidth={w} strokeLinecap="round" />
      <polygon points={head} fill={color} />
    </g>
  )
}

export function HeroArt() {
  return (
    <svg
      viewBox="0 0 560 500"
      role="img"
      aria-label="Illustration: a technician repairing a washing machine while a phone shows quotations to compare"
    >
      <defs>
        <linearGradient id="h-glass" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#d1fae5" />
          <stop offset="1" stopColor="#6ee7b7" />
        </linearGradient>
        <linearGradient id="h-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#dcfce7" />
          <stop offset="1" stopColor="#bbf7d0" />
        </linearGradient>
      </defs>
      <circle cx="285" cy="250" r="215" fill="url(#h-bg)" />
      <circle cx="285" cy="250" r="215" fill="none" stroke="#86efac" strokeWidth="2" strokeDasharray="3 9" strokeLinecap="round" />
      {/* washing machine */}
      <ellipse cx="260" cy="438" rx="130" ry="14" fill="#14532d" opacity=".14" />
      <rect x="150" y="110" width="220" height="320" rx="26" fill="#fff" />
      <rect x="150" y="110" width="220" height="62" rx="26" fill="#f1f5f9" />
      <rect x="150" y="150" width="220" height="22" fill="#f1f5f9" />
      <circle cx="190" cy="141" r="13" fill="#14532d" />
      <circle cx="190" cy="141" r="4" fill="#dcfce7" />
      <rect x="226" y="131" width="62" height="8" rx="4" fill="#cbd5e1" />
      <rect x="226" y="145" width="38" height="8" rx="4" fill="#cbd5e1" />
      <circle cx="338" cy="141" r="8" fill="#16a34a" />
      <circle cx="260" cy="296" r="82" fill="#e2e8f0" />
      <circle cx="260" cy="296" r="68" fill="#64748b" />
      <circle cx="260" cy="296" r="58" fill="url(#h-glass)" />
      <path d="M204 300c14-10 28 10 42 0s28 10 42 0 20 4 28 0a58 58 0 0 1-112 20z" fill="#34d399" opacity=".55" />
      <ellipse cx="238" cy="268" rx="16" ry="9" fill="#fff" opacity=".6" transform="rotate(-30 238 268)" />
      <rect x="168" y="408" width="30" height="10" rx="5" fill="#cbd5e1" />
      <rect x="322" y="408" width="30" height="10" rx="5" fill="#cbd5e1" />
      {/* technician */}
      <rect x="402" y="392" width="20" height="46" rx="8" fill="#1f2937" />
      <rect x="436" y="392" width="20" height="46" rx="8" fill="#1f2937" />
      <rect x="396" y="430" width="32" height="12" rx="6" fill="#0f172a" />
      <rect x="430" y="430" width="32" height="12" rx="6" fill="#0f172a" />
      <rect x="388" y="268" width="84" height="136" rx="30" fill="#15803d" />
      <rect x="388" y="372" width="84" height="12" fill="#14532d" opacity=".35" />
      <path d="M420 268h20l-10 18z" fill="#dcfce7" />
      <rect x="402" y="300" width="22" height="22" rx="5" fill="#166534" />
      <circle cx="430" cy="226" r="34" fill="#f2c4a0" />
      <path d="M394 220a36 36 0 0 1 72 0v4h-72z" fill="#14532d" />
      <rect x="388" y="218" width="84" height="10" rx="5" fill="#166534" />
      <circle cx="418" cy="240" r="3.4" fill="#1f2937" />
      <circle cx="442" cy="240" r="3.4" fill="#1f2937" />
      <path d="M420 254q10 8 20 0" fill="none" stroke="#9a5b3c" strokeWidth="3" strokeLinecap="round" />
      {/* arm and wrench */}
      <path d="M392 296 346 318" stroke="#15803d" strokeWidth="26" strokeLinecap="round" />
      <circle cx="338" cy="322" r="13" fill="#f2c4a0" />
      <g transform="rotate(-28 318 332)">
        <rect x="286" y="326" width="58" height="12" rx="6" fill="#94a3b8" />
        <circle cx="286" cy="332" r="14" fill="#94a3b8" />
        <rect x="271" y="327" width="14" height="10" fill="#dcfce7" />
      </g>
      <path d="M468 300c16 10 22 36 12 62" fill="none" stroke="#15803d" strokeWidth="24" strokeLinecap="round" />
      <circle cx="478" cy="366" r="12" fill="#f2c4a0" />
      {/* toolbox */}
      <rect x="316" y="404" width="62" height="34" rx="8" fill="#f59e0b" />
      <rect x="338" y="396" width="18" height="12" rx="5" fill="none" stroke="#b45309" strokeWidth="4" />
      <rect x="316" y="418" width="62" height="5" fill="#b45309" opacity=".4" />
      {/* floating cards */}
      <g transform="translate(40 70)">
        <rect width="168" height="118" rx="16" fill="#fff" />
        <rect x="14" y="14" width="70" height="9" rx="4.5" fill="#14532d" />
        {[0, 1, 2].map((i) => (
          <g key={i} transform={`translate(14 ${38 + i * 24})`}>
            <rect width="140" height="18" rx="9" fill={i === 1 ? '#dcfce7' : '#f1f5f9'} />
            <circle cx="9" cy="9" r="5" fill={i === 1 ? '#16a34a' : '#cbd5e1'} />
            <rect x="22" y="6" width={48 + i * 10} height="6" rx="3" fill={i === 1 ? '#15803d' : '#cbd5e1'} />
          </g>
        ))}
      </g>
      <g transform="translate(398 66)">
        <rect width="132" height="62" rx="16" fill="#fff" />
        <circle cx="30" cy="31" r="16" fill="#dcfce7" />
        <path d="m22 31 6 6 11-12" fill="none" stroke="#15803d" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="56" y="20" width="60" height="8" rx="4" fill="#14532d" />
        <rect x="56" y="36" width="42" height="7" rx="3.5" fill="#cbd5e1" />
      </g>
      <g transform="translate(64 372)">
        <circle cx="38" cy="38" r="38" fill="#fff" />
        <Arc cx={38} cy={38} r={20} from={200} to={320} color="#16a34a" w={6} />
        <Arc cx={38} cy={38} r={20} from={20} to={140} color="#14532d" w={6} />
      </g>
      <path d="M498 214c26-4 40 14 34 36-24 4-40-10-34-36z" fill="#16a34a" />
      <path d="M498 214c10 12 22 22 34 36" fill="none" stroke="#dcfce7" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}

export function AuthArt() {
  const card = (x: number, y: number, children: ReactNode, k: string) => (
    <g key={k} transform={`translate(${x} ${y})`}>
      <rect width="92" height="92" rx="22" fill="#fff" opacity=".96" />
      <g transform="translate(16 16)" fill="none" stroke="#15803d" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
        {children}
      </g>
    </g>
  )
  return (
    <svg viewBox="0 0 520 420" role="img" aria-label="Illustration: household appliances around a recycling loop">
      <circle cx="260" cy="210" r="150" fill="#ffffff14" />
      <circle
        cx="260"
        cy="210"
        r="150"
        fill="none"
        stroke="#86efac"
        strokeOpacity=".5"
        strokeWidth="2"
        strokeDasharray="2 9"
        strokeLinecap="round"
      />
      <circle cx="260" cy="210" r="96" fill="#ffffff1f" />
      <Arc cx={260} cy={210} r={64} from={200} to={320} color="#4ade80" w={11} />
      <Arc cx={260} cy={210} r={64} from={320} to={80} color="#bbf7d0" w={11} />
      <Arc cx={260} cy={210} r={64} from={80} to={200} color="#fff" w={11} />
      {card(
        40,
        40,
        <>
          <rect x="6" y="2" width="48" height="56" rx="8" />
          <circle cx="30" cy="36" r="13" />
          <path d="M14 12h6M26 12h6" />
        </>,
        'w',
      )}
      {card(
        388,
        56,
        <>
          <rect x="2" y="8" width="56" height="36" rx="6" />
          <path d="M20 54h20M30 44v10" />
        </>,
        't',
      )}
      {card(
        32,
        280,
        <>
          <rect x="8" y="6" width="44" height="30" rx="4" />
          <path d="M2 44h56l-6-8H8z" />
        </>,
        'l',
      )}
      {card(
        396,
        268,
        <>
          <rect x="16" y="2" width="28" height="56" rx="7" />
          <path d="M26 50h8" />
        </>,
        'p',
      )}
      <g fill="#4ade80">
        <path d="M232 400c-18-30 4-52 40-48-2 30-14 48-40 48z" />
      </g>
    </svg>
  )
}

export function EcoArt() {
  const node = (x: number, y: number, label: string, fill: string, color: string) => (
    <g key={label} transform={`translate(${x} ${y})`}>
      <circle r="58" fill={fill} />
      <text
        textAnchor="middle"
        y="6"
        fontFamily="'Plus Jakarta Sans Variable', Inter, sans-serif"
        fontWeight="700"
        fontSize="19"
        fill={color}
      >
        {label}
      </text>
    </g>
  )
  return (
    <svg viewBox="0 0 440 400" role="img" aria-label="Diagram: repair, reuse, recycle as one loop">
      <circle cx="220" cy="210" r="132" fill="none" stroke="#ffffff33" strokeWidth="2" strokeDasharray="3 10" strokeLinecap="round" />
      <Arc cx={220} cy={210} r={132} from={-70} to={-20} color="#4ade80" w={7} />
      <Arc cx={220} cy={210} r={132} from={50} to={100} color="#86efac" w={7} />
      <Arc cx={220} cy={210} r={132} from={170} to={220} color="#fff" w={7} />
      {node(220, 78, 'Repair', '#dcfce7', '#14532d')}
      {node(334, 276, 'Reuse', '#bbf7d0', '#14532d')}
      {node(106, 276, 'Recycle', '#4ade80', '#0f3d22')}
      <path d="M200 205c0-22 20-34 40-30 0 22-14 40-40 30z" fill="#4ade80" />
      <path d="M200 205c10-8 22-18 32-26" stroke="#0f3d22" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    </svg>
  )
}

export const RecycleMark = Recycle
