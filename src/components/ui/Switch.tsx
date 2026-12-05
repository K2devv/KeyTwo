import * as motion from 'motion/react-m'
import { haptic } from '../../lib/haptics'
import { SNAPPY } from '../../lib/motion'

interface SwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  label: string
}

/** Toggle switch with a springy knob. Rendered as a real checkbox for accessibility. */
export function Switch({ checked, onChange, label }: SwitchProps) {
  return (
    <span className="relative inline-flex shrink-0">
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={checked}
        onChange={(e) => {
          haptic('select')
          onChange(e.target.checked)
        }}
        className="peer absolute inset-0 z-10 cursor-pointer opacity-0"
      />
      <span
        aria-hidden="true"
        className={`flex h-6 w-11 items-center rounded-full p-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--k-focus)] peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-panel ${
          checked ? 'justify-end bg-accent' : 'justify-start bg-line-strong'
        }`}
      >
        <motion.span layout transition={{ ...SNAPPY }} className="size-5 rounded-full bg-white shadow-md" />
      </span>
    </span>
  )
}
