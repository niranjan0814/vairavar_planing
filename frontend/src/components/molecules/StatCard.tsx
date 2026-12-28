import { Typography } from '@/components/atoms';
import { cn } from '@/lib/utils';

interface StatCardProps {
  label: string;
  value: string;
  subtitle: string;
  subtitleTone?: 'muted' | 'success';
  className?: string;
}

export function StatCard({
  label,
  value,
  subtitle,
  subtitleTone = 'muted',
  className,
}: StatCardProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 p-gutter-md rounded-[20px] bg-surface border border-outline-variant',
        className
      )}
    >
      <Typography variant="body-sm" as="span">
        {label}
      </Typography>
      <Typography variant="headline-md" as="span" className="tabular-nums">
        {value}
      </Typography>
      <span
        className={cn(
          'text-body-sm font-medium',
          subtitleTone === 'success' ? 'text-success' : 'text-on-surface-variant'
        )}
      >
        {subtitle}
      </span>
    </div>
  );
}
