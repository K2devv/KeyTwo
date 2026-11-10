import type { InputHTMLAttributes } from 'react'

interface AmountInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value: string
  onChange: (value: string) => void
  large?: boolean
  /** Currency sign shown in the field (₱ by default). */
  symbol?: string
}

/** Amount text field: allows digits, commas and one decimal point. */
export function AmountInput({ value, onChange, large, symbol = '₱', className = '', ...rest }: AmountInputProps) {
  // Wider signs ("US$", "AED") need more room before the digits.
  const pad = large ? 0.9 + symbol.length * 0.9 : 0.85 + symbol.length * 0.6
  return (
    <div className={`relative ${className}`}>
      <span className={`pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted ${large ? 'text-2xl' : 'text-sm'}`}>{symbol}</span>
      <input
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(e) => {
          const v = e.target.value
          if (/^[\d,]*\.?\d{0,2}$/.test(v)) onChange(v)
        }}
        className={`field tabular ${large ? 'h-14 text-2xl font-semibold' : ''}`}
        style={{ paddingLeft: `${pad + 0.5}rem` }}
        placeholder="0.00"
        {...rest}
      />
    </div>
  )
}
