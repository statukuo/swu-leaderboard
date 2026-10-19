import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

describe('SeasonRepository', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  it('allows only one active season', async () => {
    await expect(t.ctx.seasons.create({ name: 'Second', startingRating: 1200 })).rejects.toMatchObject({
      code: expect.stringMatching(/^(23505|SQLITE_CONSTRAINT_UNIQUE)$/),
    });
  });

  it('lists the active season first, then newest to oldest', async () => {
    const first = (await t.ctx.seasons.findActive())!;
    await t.ctx.seasons.end(first.id, new Date(Date.now() + 1000));
    const second = await t.ctx.seasons.create({ name: 'Two', startingRating: 1200, startedAt: new Date(Date.now() + 2000) });
    await t.ctx.seasons.end(second.id, new Date(Date.now() + 3000));
    const third = await t.ctx.seasons.create({ name: 'Three', startingRating: 1200, startedAt: new Date(Date.now() - 5000) });

    expect((await t.ctx.seasons.list()).map((s) => s.id)).toEqual([third.id, second.id, first.id]);
    expect(await t.ctx.seasons.count()).toBe(3);
  });

  it('trims names on rename', async () => {
    const season = (await t.ctx.seasons.findActive())!;
    expect((await t.ctx.seasons.rename(season.id, '  Winter  ')).name).toBe('Winter');
  });
});
