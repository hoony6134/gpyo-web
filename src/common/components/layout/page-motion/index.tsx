import { type ReactNode, useEffect, useMemo } from 'react';

import { useMatches } from '@tanstack/react-router';

import { motion } from 'framer-motion';

import { cn } from '@/common/utils';

/** 마지막으로 떠오르게 한 화면. 같은 화면 안에서 뼈대가 내용으로 바뀔 때는 다시 움직이지 않게 한다. */
const shown = { id: '' };

/**
 * 화면이 바뀔 때 틀(옆 메뉴, 둥근 판, 바깥 배경)은 그대로 두고 안쪽 내용만 살짝 떠오르게 한다.
 * 움직임 줄이기 설정이면 바로 바뀐다(루트의 MotionConfig).
 */
export function PageMotion({ className, children }: PageMotion.Props) {
  // 주소가 아니라 지금 그려진 화면을 기준으로 삼는다. 주소는 이동을 시작할 때 먼저 바뀐다.
  const id = useMatches({ select: (m) => m[m.length - 1]?.id ?? '' });
  const fresh = useMemo(() => shown.id !== id, [id]);
  useEffect(() => {
    shown.id = id;
  }, [id]);
  return (
    <motion.div
      key={id}
      className={cn('flex flex-1 flex-col', className)}
      initial={fresh ? { opacity: 0, y: 10 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

export namespace PageMotion {
  export type Props = { className?: string; children: ReactNode };
}
