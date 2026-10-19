import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, type TestApp } from '../support/app.js';

describe('PlayerRatingRepository', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  async function ratedPlayer() {
    const season = (await t.ctx.seasons.findActive())!;
    return { season, user: await createUser(t.ctx) };
  }

  it('keeps an existing rating when the player is added again', async () => {
    const { season, user } = await ratedPlayer();
    await t.ctx.ratings.update(season.id, user.id, { rating: 1400 });
    await t.ctx.ratings.addPlayer(season.id, user.id, 1200);
    expect((await t.ctx.ratings.find(season.id, user.id))!.rating).toBe(1400);
  });

  it('only adds approved players to a season', async () => {
    const approved = await createUser(t.ctx);
    const pending = await createUser(t.ctx, { status: 'pending' });
    // Only one season can be active.
    await t.ctx.seasons.end((await t.ctx.seasons.findActive())!.id);
    const season = await t.ctx.seasons.create({ name: 'Other', startingRating: 1000 });
    await t.ctx.ratings.addApprovedPlayers(season.id, 1000);

    const ids = (await t.ctx.ratings.listForSeason(season.id)).map((r) => r.userId);
    expect(ids).toContain(approved.id);
    expect(ids).not.toContain(pending.id);
  });
});
