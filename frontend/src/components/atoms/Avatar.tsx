import { cn } from '@/lib/utils';

interface AvatarProps {
  name: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'dark' | 'primary';
  className?: string;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const sizeClasses = {
  sm: 'w-[36px] h-[36px] text-label-sm',
  md: 'w-[40px] h-[40px] text-label-sm',
  lg: 'w-[56px] h-[56px] text-title-lg',
};

const toneClasses = {
  light: 'bg-surface-container text-on-surface border border-outline-variant',
  dark: 'bg-secondary text-on-secondary',
  primary: 'bg-primary text-on-primary',
};

export function Avatar({
  name,
  size = 'md',
  tone = 'light',
  className,
}: AvatarProps) {
  return (
    <span
      aria-label={name}
      className={cn(
        'inline-flex items-center justify-center rounded-full font-semibold shrink-0 select-none',
        sizeClasses[size],
        toneClasses[tone],
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
