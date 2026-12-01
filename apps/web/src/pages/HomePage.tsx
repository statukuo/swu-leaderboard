import { useAuth } from '../hooks/useAuth';
import { Leaderboard } from '../components/Leaderboard';
import { PopularLeaders } from '../components/PopularLeaders';
import { MetaLeaders } from '../components/MetaLeaders';

/** Logged-in home: the current season's leaderboard, with the player's own row highlighted. */
export function HomePage() {
  const { user } = useAuth();
  return (
    <section data-testid="home" aria-label="Home">
      <h1>Leaderboard</h1>
      <Leaderboard highlightUserId={user?.id} />
      <MetaLeaders />
      <PopularLeaders />
    </section>
  );
}
