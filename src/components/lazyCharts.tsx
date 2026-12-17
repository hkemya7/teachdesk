import { lazy, Suspense, type ComponentProps } from 'react';

// The chart library is big, so it is downloaded only when a chart is first shown.
const Distribution = lazy(() => import('./charts').then((m) => ({ default: m.DistributionChart })));
const TrendLine = lazy(() => import('./charts').then((m) => ({ default: m.TrendChart })));

type DistProps = ComponentProps<typeof import('./charts').DistributionChart>;
type TrendProps = ComponentProps<typeof import('./charts').TrendChart>;

export function DistributionChart(props: DistProps) {
  return <Suspense fallback={<div className="h-48" />}><Distribution {...props} /></Suspense>;
}

export function TrendChart(props: TrendProps) {
  return <Suspense fallback={<div className="h-40" />}><TrendLine {...props} /></Suspense>;
}
