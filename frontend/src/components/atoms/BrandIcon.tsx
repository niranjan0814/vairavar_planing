import Image from 'next/image';
import { cn } from '@/lib/utils';

interface BrandIconProps {
  className?: string;
}

export function BrandIcon({ className }: BrandIconProps) {
  return (
    <div
      className={cn(
        'inline-flex items-center justify-center rounded-md bg-secondary px-2.5 py-1.5 shrink-0',
        className
      )}
    >
      <Image
        src="/images/bw-logo.webp"
        alt="Black and White Burger"
        width={140}
        height={59}
        priority
        className="w-[96px] h-auto object-contain select-none"
      />
    </div>
  );
}
