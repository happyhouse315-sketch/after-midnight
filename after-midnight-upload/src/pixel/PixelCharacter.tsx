import { useEffect, useRef } from 'react';
import type { Appearance } from '@shared/player';
import { drawCharacter, H, W } from './character';

interface Props {
  appearance: Appearance;
  scale?: number;
  idle?: boolean; // 숨쉬기 애니메이션
  dim?: boolean; // 오프라인 등
  flip?: boolean;
  className?: string;
  title?: string;
}

/** 도트 캐릭터 1명. 정수 배율로 그려 픽셀이 뭉개지지 않습니다. */
export function PixelCharacter({ appearance, scale = 6, idle = true, dim, flip, className = '', title }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W * scale, H * scale);
    drawCharacter(ctx, appearance, scale);
  }, [appearance, scale]);

  return (
    <canvas
      ref={ref}
      width={W * scale}
      height={H * scale}
      role="img"
      aria-label={title ?? '수사관 캐릭터'}
      className={`pixel-char ${idle ? 'idle' : ''} ${dim ? 'dim' : ''} ${flip ? 'flip' : ''} ${className}`}
    />
  );
}
