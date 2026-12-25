import { Outlet, createRootRoute } from '@tanstack/react-router';

import { MotionConfig } from 'framer-motion';

import { Toaster } from '@/common/components';
import { ErrorPage, NotFoundPage } from '@/common/pages';
import { UpdatePrompt } from '@/features/pwa';

export const Route = createRootRoute({
  notFoundComponent: NotFoundPage,
  errorComponent: ({ error, reset }) => <ErrorPage error={error} reset={reset} />,
  component: Root,
});

/** 화면 전환의 움직임은 각 틀 안쪽(PageMotion)에서 건다. 여기서는 움직임 줄이기 설정만 따른다. */
function Root() {
  return (
    <MotionConfig reducedMotion="user">
      <Outlet />
      <Toaster />
      <UpdatePrompt />
    </MotionConfig>
  );
}
