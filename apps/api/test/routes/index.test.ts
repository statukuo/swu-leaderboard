import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../support/app.js';

describe('api routes', () => {
  let t: TestApp | undefined;
  afterEach(() => t?.close());

  it('reports health with the database status', async () => {
    t = await createTestApp();
    expect((await request(t.app).get('/api/health')).body).toEqual({ status: 'ok' });

    await t.ctx.db.destroy();
    const down = await request(t.app).get('/api/health');
    expect(down.status).toBe(503);
    expect(down.body).toEqual({ status: 'db-down' });
    t = undefined;
  });

  it('answers unknown API paths with a JSON 404', async () => {
    t = await createTestApp();
    const res = await request(t.app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('protects every non-auth route group', async () => {
    t = await createTestApp();
    for (const url of ['/api/account/seasons', '/api/seasons', '/api/matches', '/api/players', '/api/notifications', '/api/admin/users']) {
      expect((await request(t.app).get(url)).status, url).toBe(401);
    }
  });

  it('rejects oversized JSON bodies', async () => {
    t = await createTestApp();
    const res = await request(t.app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(200_000) }));
    expect(res.status).toBe(413);
    expect(res.body).toEqual({ error: 'Request body is too large' });
  });

  it('rejects malformed JSON with a 400', async () => {
    t = await createTestApp();
    const res = await request(t.app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid request body' });
  });

  it('serves the built web app with a fallback to index.html', async () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'swu-web-'));
    fs.writeFileSync(path.join(dist, 'index.html'), '<div id="root"></div>');
    fs.writeFileSync(path.join(dist, 'app.js'), 'console.log(1)');
    try {
      t = await createTestApp({ webDistDir: dist });
      expect((await request(t.app).get('/app.js')).text).toBe('console.log(1)');
      const page = await request(t.app).get('/admin/seasons');
      expect(page.status).toBe(200);
      expect(page.text).toContain('<div id="root">');
      // API paths never fall back to the web app.
      expect((await request(t.app).get('/api/nope')).status).toBe(404);
    } finally {
      fs.rmSync(dist, { recursive: true, force: true });
    }
  });
});
