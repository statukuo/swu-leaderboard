import type { CSSProperties } from 'react';
import { Link } from 'react-router';
import { getRandomLeaderIdList, Leader } from '@swu/shared';
import { Leaderboard } from '../components/Leaderboard';
import { PopularLeaders } from '../components/PopularLeaders';
import { MetaLeaders } from '../components/MetaLeaders';
import './LandingPage.less';

/** Public home: the current season's leaderboard and most played leaders, with a prompt to join. */
export function LandingPage() {
  const heroCards = getRandomLeaderIdList(5).filter((l: Leader) => l?.image);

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
      <MetaLeaders />
      <PopularLeaders />
    </section>
  );
}
