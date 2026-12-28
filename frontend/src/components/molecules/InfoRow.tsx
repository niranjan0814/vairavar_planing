import { type LucideIcon } from 'lucide-react';
import { Typography } from '@/components/atoms';

interface InfoRowProps {
  icon: LucideIcon;
  label: string;
  value: string;
}

export function InfoRow({ icon: Icon, label, value }: InfoRowProps) {
  return (
    <div className="flex items-center gap-gutter-md py-gutter-sm">
      <div className="w-[40px] h-[40px] rounded-full bg-surface-container border border-outline-variant flex items-center justify-center shrink-0 text-on-surface-variant">
        <Icon className="w-4 h-4" aria-hidden="true" />
      </div>
      <div className="flex flex-col min-w-0 gap-0.5">
        <Typography variant="body-sm" as="span">
          {label}
        </Typography>
        <Typography variant="label-md" as="span" className="break-all">
          {value}
        </Typography>
      </div>
    </div>
  );
}
