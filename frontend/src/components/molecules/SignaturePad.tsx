'use client';

import * as React from 'react';
import { Eraser } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface SignaturePadProps {
  label?: string;
  clearLabel?: string;
  hint?: string;
  onChange: (dataUrl: string | null) => void;
  className?: string;
}

export function SignaturePad({
  label,
  clearLabel = 'Clear',
  hint = 'Sign here',
  onChange,
  className,
}: SignaturePadProps) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const drawingRef = React.useRef(false);
  const [hasStroke, setHasStroke] = React.useState(false);

  function getPoint(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (event.clientX - rect.left) * scaleX,
      y: (event.clientY - rect.top) * scaleY,
    };
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    canvas.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    const { x, y } = getPoint(event);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const { x, y } = getPoint(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    if (!hasStroke) setHasStroke(true);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      canvas.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
    onChange(canvas.toDataURL('image/png'));
  }

  function handleClear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStroke(false);
    onChange(null);
  }

  return (
    <div className={cn('flex flex-col gap-1.5 w-full', className)}>
      <div className="flex items-center justify-between gap-2">
        {label ? (
          <span className="text-label-md text-on-surface">{label}</span>
        ) : (
          <span />
        )}
        {hasStroke ? (
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 text-label-sm text-on-surface-variant hover:text-on-surface cursor-pointer"
          >
            <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{clearLabel}</span>
          </button>
        ) : null}
      </div>

      <div className="relative rounded-[16px] border border-dashed border-outline bg-surface-container/60 overflow-hidden">
        {!hasStroke ? (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-body-sm text-on-surface-variant/60 select-none">
            {hint}
          </span>
        ) : null}
        <canvas
          ref={canvasRef}
          width={640}
          height={200}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="w-full h-[130px] touch-none cursor-crosshair block"
        />
      </div>
    </div>
  );
}
