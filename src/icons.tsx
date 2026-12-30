import type { SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement>

const base: IconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
}

export const TodayIcon = ({ className = 'h-5 w-5', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </svg>
)

export const PlanIcon = ({ className = 'h-5 w-5', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <rect x="3" y="4" width="18" height="18" rx="2" />
    <path d="M16 2v4M8 2v4M3 10h18" />
  </svg>
)

export const MoneyIcon = ({ className = 'h-5 w-5', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <rect x="2" y="5" width="20" height="14" rx="2" />
    <path d="M2 10h20M16 14h2" />
  </svg>
)

export const ListsIcon = ({ className = 'h-5 w-5', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" />
  </svg>
)

export const MoreIcon = ({ className = 'h-5 w-5', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
)

export const PlusIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M12 5v14M5 12h14" />
  </svg>
)

export const DotsIcon = ({ className = 'h-5 w-5', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" />
  </svg>
)

export const ChevronDownIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="m6 9 6 6 6-6" />
  </svg>
)

export const ChevronRightIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="m9 18 6-6-6-6" />
  </svg>
)

export const CloseIcon = ({ className = 'h-5 w-5', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M18 6 6 18M6 6l12 12" />
  </svg>
)

export const MapPinIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
)

export const TicketIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
    <path d="M13 5v2M13 17v2M13 11v2" />
  </svg>
)

export const EditIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
  </svg>
)

export const CopyIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <rect x="9" y="9" width="13" height="13" rx="2" />
    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
  </svg>
)

export const RefreshIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <path d="M21 3v6h-6" />
  </svg>
)

export const CheckIcon = ({ className = 'h-4 w-4', ...p }: IconProps) => (
  <svg {...base} className={className} {...p}>
    <path d="M20 6 9 17l-5-5" />
  </svg>
)

export function SparklesIcon({ className = 'h-4 w-4', ...p }: IconProps) {
  return (
    <svg {...base} className={className} {...p}>
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
      <path d="M19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z" />
    </svg>
  )
}

export function NavigationIcon({ className = 'h-4 w-4', ...p }: IconProps) {
  return (
    <svg {...base} className={className} {...p}>
      <polygon points="3 11 22 2 13 21 11 13 3 11" />
    </svg>
  )
}
