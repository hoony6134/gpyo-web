import { Outlet, createRootRoute, useMatches } from '@tanstack/react-router';

import { MotionConfig, motion } from 'framer-motion';

import { Toaster } from '@/common/components';
import { ErrorPage, NotFoundPage } from '@/common/pages';
import { UpdatePrompt } from '@/features/pwa';

export const Route = createRootRoute({
  notFoundComponent: NotFoundPage,
  errorComponent: ({ error, reset }) => <ErrorPage error={error} reset={reset} />,
  component: Root,
});

/** 화면이 바뀔 때마다 새 화면을 살짝 떠오르게 한다. 움직임 줄이기 설정이면 바로 바뀐다. */
function Root() {
  // 주소가 아니라 지금 그려진 화면을 기준으로 삼는다. 주소는 이동을 시작할 때 먼저 바뀌므로,
  // 그걸 key 로 쓰면 떠나는 화면이 다시 만들어지면서 진행 중이던 일(제출 등)이 끊긴다.
  const pathname = useMatches({ select: (m) => m[m.length - 1]?.id ?? '' });
  return (
    <MotionConfig reducedMotion="user">
      <motion.div
        key={pathname}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <Outlet />
      </motion.div>
      <Toaster />
      <UpdatePrompt />
    </MotionConfig>
  );
}
