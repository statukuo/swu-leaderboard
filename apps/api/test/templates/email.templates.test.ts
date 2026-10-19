import { describe, expect, it } from 'vitest';
import { approvedEmail, verificationEmail } from '../../src/templates/email.templates.js';

describe('email templates', () => {
  it('builds the verification email with the link in both bodies', () => {
    const email = verificationEmail('rey@example.com', 'Rey', 'http://app.test/verify-email?token=abc');
    expect(email.to).toBe('rey@example.com');
    expect(email.subject).toBe('Confirm your email for SWU Leaderboard');
    expect(email.text).toContain('Hi Rey');
    expect(email.text).toContain('http://app.test/verify-email?token=abc');
    expect(email.html).toContain('href="http://app.test/verify-email?token=abc"');
  });

  it('builds the approval email with a login link', () => {
    const email = approvedEmail('rey@example.com', 'Rey', 'http://app.test/login');
    expect(email.subject).toBe('Your SWU Leaderboard account was approved');
    expect(email.text).toContain('http://app.test/login');
    expect(email.html).toContain('href="http://app.test/login"');
  });

  it('escapes HTML in the display name and link', () => {
    const email = verificationEmail('x@example.com', '<script>"Kylo"</script>', 'http://app.test/?a=1&b="2"');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;&quot;Kylo&quot;&lt;/script&gt;');
    expect(email.html).toContain('a=1&amp;b=&quot;2&quot;');
  });
});
