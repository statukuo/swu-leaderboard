import { describe, expect, it, vi } from 'vitest';
import { ConsoleMailer, MemoryMailer, ResendMailer, sendSafely, type Email } from '../../src/services/mailer.service.js';

const email: Email = { to: 'rey@example.com', subject: 'Hello', text: 'Hi', html: '<p>Hi</p>' };

describe('MemoryMailer', () => {
  it('keeps sent emails and finds the last one per recipient', async () => {
    const mailer = new MemoryMailer();
    await mailer.send(email);
    await mailer.send({ ...email, subject: 'Second' });
    await mailer.send({ ...email, to: 'kylo@example.com' });

    expect(mailer.sent).toHaveLength(3);
    expect(mailer.lastTo('rey@example.com')?.subject).toBe('Second');
    expect(mailer.lastTo('finn@example.com')).toBeUndefined();
  });
});

describe('ConsoleMailer', () => {
  it('prints the email', async () => {
    await new ConsoleMailer().send(email);
    expect(console.log).toHaveBeenCalledWith(expect.stringContaining('email to rey@example.com: Hello'));
  });
});

describe('ResendMailer', () => {
  it('posts the email to the Resend API', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));
    await new ResendMailer('re_key', 'SWU <noreply@example.com>').send(email);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer re_key' });
    expect(JSON.parse(init?.body as string)).toEqual({ from: 'SWU <noreply@example.com>', ...email });
  });

  it('throws when Resend rejects the email', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('domain not verified', { status: 403 }));
    await expect(new ResendMailer('re_key', 'a@b.co').send(email)).rejects.toThrow(
      'Resend rejected email (403): domain not verified',
    );
  });
});

describe('sendSafely', () => {
  it('logs and swallows delivery errors', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const mailer = { send: vi.fn().mockRejectedValue(new Error('down')) };

    await expect(sendSafely(mailer, email)).resolves.toBeUndefined();
    expect(error).toHaveBeenCalledWith('Failed to send "Hello" to rey@example.com', expect.any(Error));
  });
});
