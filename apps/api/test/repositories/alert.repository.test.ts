import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, type TestApp } from '../support/app.js';

describe('AlertRepository', () => {
  let t: TestApp;
  beforeEach(async () => {
    t = await createTestApp();
  });
  afterEach(() => t.close());

  async function people() {
    return {
      admin: await createUser(t.ctx, { displayName: 'Boss', role: 'admin' }),
      rey: await createUser(t.ctx, { displayName: 'Rey' }),
      kylo: await createUser(t.ctx, { displayName: 'Kylo' }),
    };
  }

  it('creates open alerts', async () => {
    const { rey } = await people();
    const alert = await t.ctx.alerts.create({ type: 'report_burst', userId: rey.id, otherUserId: null, count: 4, windowHours: 1 });
    expect(alert).toMatchObject({ type: 'report_burst', userId: rey.id, otherUserId: null, count: 4, windowHours: 1, dismissedAt: null });
    expect(await t.ctx.alerts.findById(alert.id)).toEqual(alert);
  });

  it('finds the latest alert for a type and players', async () => {
    const { rey, kylo } = await people();
    const solo = await t.ctx.alerts.create({ type: 'report_burst', userId: rey.id, otherUserId: null, count: 4, windowHours: 1 });
    const pair = await t.ctx.alerts.create({ type: 'repeated_opponent', userId: rey.id, otherUserId: kylo.id, count: 6, windowHours: 24 });

    expect((await t.ctx.alerts.findLatest('report_burst', rey.id, null))?.id).toBe(solo.id);
    expect((await t.ctx.alerts.findLatest('repeated_opponent', rey.id, kylo.id))?.id).toBe(pair.id);
    expect(await t.ctx.alerts.findLatest('repeated_opponent', rey.id, null)).toBeNull();
    expect(await t.ctx.alerts.findLatest('report_burst', kylo.id, null)).toBeNull();
  });

  it('records more activity', async () => {
    const { rey } = await people();
    const alert = await t.ctx.alerts.create({ type: 'report_burst', userId: rey.id, otherUserId: null, count: 4, windowHours: 1 });
    await t.ctx.alerts.touch(alert.id, 7);
    expect((await t.ctx.alerts.findById(alert.id))!.count).toBe(7);
  });

  it('dismisses an alert only once and remembers who did it', async () => {
    const { admin, rey } = await people();
    const alert = await t.ctx.alerts.create({ type: 'report_burst', userId: rey.id, otherUserId: null, count: 4, windowHours: 1 });

    expect(await t.ctx.alerts.dismiss(alert.id, admin.id)).toBe(true);
    expect(await t.ctx.alerts.dismiss(alert.id, admin.id)).toBe(false);
    const [listed] = await t.ctx.alerts.list({ ids: [alert.id] });
    expect(listed).toMatchObject({ dismissedBy: admin.id, dismissedByName: 'Boss', userName: 'Rey' });
    expect(listed!.dismissedAt).toBeInstanceOf(Date);
  });

  it('lists open or dismissed alerts with names', async () => {
    const { admin, rey, kylo } = await people();
    const open = await t.ctx.alerts.create({ type: 'repeated_opponent', userId: rey.id, otherUserId: kylo.id, count: 6, windowHours: 24 });
    const closed = await t.ctx.alerts.create({ type: 'report_burst', userId: kylo.id, otherUserId: null, count: 4, windowHours: 1 });
    await t.ctx.alerts.dismiss(closed.id, admin.id);

    const openList = await t.ctx.alerts.list({ open: true });
    expect(openList.map((a) => a.id)).toEqual([open.id]);
    expect(openList[0]).toMatchObject({ userName: 'Rey', otherUserName: 'Kylo', dismissedByName: null });
    expect((await t.ctx.alerts.list({ open: false })).map((a) => a.id)).toEqual([closed.id]);
    expect(await t.ctx.alerts.list()).toHaveLength(2);
  });

  it('only accepts known alert types', async () => {
    const { rey } = await people();
    await expect(
      t.ctx.alerts.create({ type: 'nonsense' as 'report_burst', userId: rey.id, otherUserId: null, count: 1, windowHours: 1 }),
    ).rejects.toThrow(/CHECK constraint failed|alerts_type_check/);
  });
});
