import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { findLeader } from '@swu/shared';
import { Leaderboard } from '../components/Leaderboard';
import { PopularLeaders } from '../components/PopularLeaders';
import './LandingPage.less';

/** Leaders shown fanned out in the hero. Missing ids or images are simply skipped. */
const HERO_LEADERS = [
  'luke-skywalker-faithful-friend',
  'boba-fett-collecting-the-bounty',
  'darth-vader-dark-lord-of-the-sith',
  'sabine-wren-galvanized-revolutionary',
  'emperor-palpatine-galactic-ruler',
];

/** Public home: the current season's leaderboard and most played leaders, with a prompt to join. */
export function LandingPage() {
  const heroCards = HERO_LEADERS.map((id) => findLeader(id)).filter((l) => l?.image);

  return (
    <section className="landing">
      <div className="landing__hero">
        <div className="landing__copy">
          <p className="landing__kicker">Star Wars: Unlimited · Community rankings</p>
          <h1>
            Climb the <span>leaderboard</span>
          </h1>
          <p className="landing__tagline">
            Report your matches, earn ELO with every win and see who rules the season. Mixing up your leaders pays off.
          </p>
          <div className="landing__actions">
            <Link to="/register" className="btn btn--primary">
              Create account
            </Link>
            <Link to="/login" className="btn">
              Log in
            </Link>
          </div>
        </div>
        {heroCards.length > 0 && (
          <div className="landing__cards" aria-hidden="true">
            {heroCards.map((leader, index) => (
              <img
                key={leader!.id}
                src={leader!.image}
                alt=""
                className="landing__card"
                style={{ '--i': index - (heroCards.length - 1) / 2 } as CSSProperties}
              />
            ))}
          </div>
        )}
      </div>
      <Leaderboard />
      <PopularLeaders />
    </section>
  );
}
