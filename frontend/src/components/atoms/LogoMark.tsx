import Image from 'next/image';
import { cn } from '@/lib/utils';

interface LogoMarkProps {
  className?: string;
}

export function LogoMark({ className }: LogoMarkProps) {
  return (
    <Image
      src="/images/bw-logo.webp"
      alt="Black and White Burger"
      width={280}
      height={118}
      priority
      className={cn('w-[240px] h-auto object-contain select-none', className)}
    />
  );
}
