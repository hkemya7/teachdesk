// Recharts-based charts. Kept deliberately simple and calm: one hue for
// magnitude (brand teal), thin rounded bars, recessive grid, hover tooltips.
// Import these through lazyCharts.tsx so the chart library loads only when needed.
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const isDark = () => document.documentElement.classList.contains('dark');
const tone = () => (isDark()
  ? { bar: '#2dd4bf', grid: '#1e293b', axis: '#94a3b8', tipBg: '#0f172a', tipBorder: '#334155', text: '#e2e8f0' }
  : { bar: '#0d9488', grid: '#e2e8f0', axis: '#64748b', tipBg: '#ffffff', tipBorder: '#e2e8f0', text: '#0f172a' });

/** Score distribution histogram (10 bins of 10%). Single series, so no legend. */
export function DistributionChart({ bins, countLabel }: { bins: { label: string; count: number }[]; countLabel: string }) {
  const c = tone();
  return (
    <div dir="ltr" className="h-48 w-full">
      <ResponsiveContainer>
        <BarChart data={bins} margin={{ top: 8, right: 8, left: -20, bottom: 0 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="label" tick={{ fontSize: 10, fill: c.axis }} tickLine={false} axisLine={{ stroke: c.grid }} interval={0} angle={-30} textAnchor="end" height={36} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: c.axis }} tickLine={false} axisLine={false} />
          <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} formatter={(v) => [v as number, countLabel]} labelFormatter={(l) => `${l}%`}
            contentStyle={{ background: c.tipBg, border: `1px solid ${c.tipBorder}`, borderRadius: 12, color: c.text, fontSize: 13 }} />
          <Bar dataKey="count" fill={c.bar} radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** One skill's % across tests (single line, so the title names it; no legend). */
export function TrendChart({ points }: { points: { label: string; pct: number }[] }) {
  const c = tone();
  return (
    <div dir="ltr" className="h-40 w-full">
      <ResponsiveContainer>
        <LineChart data={points} margin={{ top: 8, right: 12, left: -20, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="label" tick={{ fontSize: 11, fill: c.axis }} tickLine={false} axisLine={{ stroke: c.grid }} />
          <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tick={{ fontSize: 11, fill: c.axis }} tickLine={false} axisLine={false} unit="%" />
          <Tooltip formatter={(v) => [`${v}%`, '']} separator=""
            contentStyle={{ background: c.tipBg, border: `1px solid ${c.tipBorder}`, borderRadius: 12, color: c.text, fontSize: 13 }} />
          <Line type="monotone" dataKey="pct" stroke={c.bar} strokeWidth={2} dot={{ r: 4, fill: c.bar, strokeWidth: 0 }} activeDot={{ r: 6 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
