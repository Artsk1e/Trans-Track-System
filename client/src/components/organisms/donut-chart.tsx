import { cn } from '@/lib/utils'

export interface DonutSegment {
  label: string
  value: number
  color: string
}

export interface DonutChartProps {
  data: DonutSegment[]
  total?: number
  size?: number
  strokeWidth?: number
  className?: string
}

export function DonutChart({
  className,
  data,
  total = data.reduce((sum, segment) => sum + segment.value, 0),
  size = 200,
  strokeWidth = 22,
}: DonutChartProps) {
  const radius = (size - strokeWidth) / 2
  const circumference = 2 * Math.PI * radius
  const arcs = data.reduce<{ offset: number; segments: Array<DonutSegment & { length: number; dashOffset: number }> }>((state, segment) => {
    if (total <= 0 || segment.value <= 0) return state
    const length = (segment.value / total) * circumference
    return {
      offset: state.offset + length,
      segments: [...state.segments, { ...segment, length, dashOffset: -state.offset }],
    }
  }, { offset: 0, segments: [] }).segments

  return (
    <div className={cn('flex flex-col sm:flex-row items-center justify-center gap-6', className)}>
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          className="-rotate-90"
          role="img"
          aria-label={`Shipment status distribution: ${data.map(({ label, value }) => `${label} ${value}`).join(', ')}; ${total} total shipments`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#E1E8F5"
            strokeWidth={strokeWidth}
          />
          {arcs.map((segment) => (
            <circle
              key={segment.label}
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={segment.color}
              strokeWidth={strokeWidth}
              strokeDasharray={`${segment.length} ${circumference - segment.length}`}
              strokeDashoffset={segment.dashOffset}
            />
          ))}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center" aria-hidden="true">
          <span className="text-[32px] font-bold text-heading leading-tight">{total}</span>
          <span className="text-sm text-textMuted">Shipments</span>
        </div>
      </div>

      <ul className="grid gap-3 text-sm" aria-label="Shipment status counts">
        {data.map((segment) => (
          <li key={segment.label} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-2 text-textPrimary">
              <span className="h-3 w-3 rounded-full shrink-0" style={{ backgroundColor: segment.color }} aria-hidden="true" />
              {segment.label}
            </span>
            <span className="font-semibold tabular-nums text-heading">{segment.value}</span>
          </li>
        ))}
        {data.length === 0 && <li className="text-textMuted">No shipment status data yet.</li>}
      </ul>
    </div>
  )
}
