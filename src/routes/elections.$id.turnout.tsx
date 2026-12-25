import { createFileRoute } from '@tanstack/react-router';

import { useSession } from '@/features/auth';
import { TurnoutPage } from '@/features/election';

// 로그인 없이도 열리는 주소다. 볼 수 있는지는 서버가 정한다(NONE → 404, ELECTORATE → 403, PUBLIC → 200).
export const Route = createFileRoute('/elections/$id/turnout')({
  component: TurnoutRoute,
});

function TurnoutRoute() {
  const session = useSession();
  return <TurnoutPage id={Route.useParams().id} signedIn={!!session} />;
}
