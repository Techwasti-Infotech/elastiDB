import React, { useId } from 'react';

export interface ChartSeries {
  name: string;
  color: string;
  values: number[];
}

interface TimeSeriesChartProps {
  title: string;
  subtitle?: string;
  labels: string[];
  series: ChartSeries[];
  unit?: string;
  maxValue?: number;
  height?: number;
}

export const TimeSeriesChart: React.FC<TimeSeriesChartProps> = ({
  title,
  subtitle,
  labels,
  series,
  unit = '',
  maxValue,
  height = 170,
}) => {
  const gradPrefix = useId().replace(/:/g, '');
  const width = 520;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allValues = series.flatMap((s) => s.values);
  const rawMax = allValues.length > 0 ? Math.max(...allValues) : 10;
  const yMax = maxValue ?? (rawMax <= 0 ? 10 : Math.ceil(rawMax * 1.15));

  const pointCount = Math.max(labels.length, ...series.map((s) => s.values.length), 1);

  const getX = (idx: number) => {
    if (pointCount <= 1) return padLeft + plotW / 2;
    return padLeft + (idx / (pointCount - 1)) * plotW;
  };

  const getY = (val: number) => {
    const clamped = Math.max(0, Math.min(yMax, val));
    return padTop + plotH - (clamped / yMax) * plotH;
  };

  const yTicks = [0, yMax / 2, yMax];

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px]">
          {series.map((s) => {
            const latest = s.values[s.values.length - 1];
            return (
              <span key={s.name} className="inline-flex items-center gap-1.5">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span className="text-slate-500">{s.name}:</span>
                <strong className="font-mono text-slate-900 dark:text-slate-100">
                  {latest !== undefined ? `${latest}${unit}` : '-'}
                </strong>
              </span>
            );
          })}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={title}
      >
        <defs>
          {series.map((s, idx) => (
            <linearGradient
              key={s.name}
              id={`${gradPrefix}-${idx}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop offset="0%" stopColor={s.color} stopOpacity="0.28" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>

        {/* Grid lines */}
        {yTicks.map((tick, idx) => {
          const y = getY(tick);
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="currentColor"
                className="text-slate-200 dark:text-slate-800"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono"
              >
                {Number.isInteger(tick) ? tick : tick.toFixed(1)}
                {unit}
              </text>
            </g>
          );
        })}

        {/* Series paths */}
        {series.map((s, sIdx) => {
          if (s.values.length === 0) return null;
          const pts = s.values.map((v, i) => ({ x: getX(i), y: getY(v) }));
          const linePath = pts
            .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
            .join(' ');
          const areaPath =
            pts.length > 1
              ? `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(
                  1
                )} L ${pts[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
              : '';

          return (
            <g key={s.name}>
              {areaPath && <path d={areaPath} fill={`url(#${gradPrefix}-${sIdx})`} />}
              <path
                d={linePath}
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {pts.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r="2.8" fill={s.color} />
              ))}
            </g>
          );
        })}

        {/* X axis labels (first, middle, last) */}
        {labels.length > 0 &&
          [0, Math.floor((labels.length - 1) / 2), labels.length - 1]
            .filter((idx, i, arr) => arr.indexOf(idx) === i)
            .map((idx) => (
              <text
                key={idx}
                x={getX(idx)}
                y={height - 6}
                textAnchor={idx === 0 ? 'start' : idx === labels.length - 1 ? 'end' : 'middle'}
                className="fill-slate-400 text-[10px] font-mono"
              >
                {labels[idx]}
              </text>
            ))}
      </svg>
    </div>
  );
};

interface BarItem {
  label: string;
  value: number;
  displayValue: string;
  color?: string;
}

interface HorizontalBarChartProps {
  title: string;
  subtitle?: string;
  items: BarItem[];
  maxValue?: number;
}

export const HorizontalBarChart: React.FC<HorizontalBarChartProps> = ({
  title,
  subtitle,
  items,
  maxValue,
}) => {
  const max = maxValue ?? Math.max(1, ...items.map((i) => i.value));

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
      <div>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
        {subtitle && <p className="text-[11px] text-slate-500">{subtitle}</p>}
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-500 py-4 text-center">No data available.</p>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => {
            const pct = Math.min(100, Math.max(2, (item.value / max) * 100));
            return (
              <div key={item.label} className="space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono truncate text-slate-700 dark:text-slate-300">
                    {item.label}
                  </span>
                  <span className="font-mono font-semibold shrink-0 text-slate-900 dark:text-slate-100">
                    {item.displayValue}
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: item.color || '#06b6d4',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
