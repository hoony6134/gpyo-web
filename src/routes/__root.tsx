import { Outlet, createRootRoute } from '@tanstack/react-router';

import { Toaster } from '@/common/components';
import { ErrorPage, NotFoundPage } from '@/common/pages';
import { UpdatePrompt } from '@/features/pwa';

export const Route = createRootRoute({
  notFoundComponent: NotFoundPage,
  errorComponent: ({ error, reset }) => <ErrorPage error={error} reset={reset} />,
  component: () => (
    <>
      <Outlet />
      <Toaster />
      <UpdatePrompt />
    </>
  ),
});
