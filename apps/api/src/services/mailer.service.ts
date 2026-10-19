export interface Email {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface Mailer {
  send(email: Email): Promise<void>;
}

/** Sends through the Resend HTTP API (works on Railway, which restricts outbound SMTP). */
export class ResendMailer implements Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
  ) {}

  async send(email: Email): Promise<void> {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: this.from, ...email }),
    });
    if (!res.ok) {
      throw new Error(`Resend rejected email (${res.status}): ${await res.text()}`);
    }
  }
}

/** Development fallback: prints emails instead of sending them. */
export class ConsoleMailer implements Mailer {
  async send(email: Email): Promise<void> {
    console.log(`\n--- email to ${email.to}: ${email.subject} ---\n${email.text}\n---\n`);
  }
}

/** Keeps sent emails in memory, for tests. */
export class MemoryMailer implements Mailer {
  readonly sent: Email[] = [];

  async send(email: Email): Promise<void> {
    this.sent.push(email);
  }

  lastTo(to: string): Email | undefined {
    return this.sent.filter((e) => e.to === to).at(-1);
  }
}

/**
 * Email delivery must not break the request that triggered it: the user can ask for the
 * verification email again, so failures are logged and swallowed.
 */
export async function sendSafely(mailer: Mailer, email: Email): Promise<void> {
  try {
    await mailer.send(email);
  } catch (err) {
    console.error(`Failed to send "${email.subject}" to ${email.to}`, err);
  }
}
