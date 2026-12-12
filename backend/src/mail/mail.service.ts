import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';
import * as net from 'node:net';
import * as tls from 'node:tls';

export interface SendMailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendMailResult {
  sent: boolean;
  configured: boolean;
  provider: 'smtp' | 'resend' | 'none';
}

interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user?: string;
  password?: string;
  from: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService) {}

  public getFrontendBaseUrl(): string {
    const appUrl = this.config.get<string>('APP_URL')?.trim();
    if (appUrl) return appUrl;
    const frontendUrl = this.config.get<string>('FRONTEND_URL', 'http://localhost:5173');
    return frontendUrl.split(',')[0].trim() || 'http://localhost:5173';
  }

  private getSmtpConfig(): SmtpConfig | null {
    const host = this.config.get<string>('SMTP_HOST')?.trim();
    const from = (
      this.config.get<string>('SMTP_FROM') ||
      this.config.get<string>('EMAIL_FROM') ||
      ''
    ).trim();
    if (!host || !from) return null;

    const port = Number(this.config.get<string>('SMTP_PORT', '587')) || 587;
    const secureRaw = this.config.get<string>('SMTP_SECURE')?.trim().toLowerCase();
    const secure = secureRaw ? secureRaw === 'true' : port === 465;
    const user = this.config.get<string>('SMTP_USER')?.trim() || undefined;
    const password = this.config.get<string>('SMTP_PASSWORD') || undefined;

    return { host, port, secure, user, password, from };
  }

  private getResendConfig(): { apiKey: string; from: string } | null {
    const apiKey = this.config.get<string>('RESEND_API_KEY')?.trim();
    const from = (
      this.config.get<string>('EMAIL_FROM') ||
      this.config.get<string>('SMTP_FROM') ||
      ''
    ).trim();
    if (!apiKey || !from) return null;
    return { apiKey, from };
  }

  public isConfigured(): boolean {
    return Boolean(this.getSmtpConfig() || this.getResendConfig());
  }

  public async sendMail(input: SendMailInput): Promise<SendMailResult> {
    const smtp = this.getSmtpConfig();
    if (smtp) {
      try {
        await this.sendViaSmtp(smtp, input);
        return { sent: true, configured: true, provider: 'smtp' };
      } catch (error) {
        this.logger.error(
          `SMTP delivery failed (${input.subject}): ${this.formatError(error)}`,
        );
        return { sent: false, configured: true, provider: 'smtp' };
      }
    }

    const resend = this.getResendConfig();
    if (resend) {
      try {
        const response = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resend.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: resend.from,
            to: [input.to],
            subject: input.subject,
            html: input.html,
            text: input.text,
          }),
        });
        if (!response.ok) {
          const detail = await response.text();
          this.logger.error(
            `Resend delivery failed (${response.status}): ${detail.slice(0, 300)}`,
          );
          return { sent: false, configured: true, provider: 'resend' };
        }
        return { sent: true, configured: true, provider: 'resend' };
      } catch (error) {
        this.logger.error(
          `Resend delivery failed: ${error instanceof Error ? error.message : String(error)}`,
        );
        return { sent: false, configured: true, provider: 'resend' };
      }
    }

    return { sent: false, configured: false, provider: 'none' };
  }

  public sendMailAsync(input: SendMailInput): void {
    void this.sendMail(input).catch((error) => {
      this.logger.error(
        `Background email dispatch error: ${error instanceof Error ? error.message : String(error)}`,
      );
    });
  }

  private formatError(error: unknown): string {
    if (error && typeof error === 'object') {
      const errObj = error as { message?: string; code?: string; errors?: unknown[] };
      if (Array.isArray(errObj.errors) && errObj.errors.length > 0) {
        return errObj.errors.map((e) => this.formatError(e)).join(' ; ');
      }
      const msg = errObj.message || '';
      const code = errObj.code ? `[${errObj.code}] ` : '';
      if (msg || code) return `${code}${msg}`.trim();
    }
    return String(error);
  }

  private extractEnvelopeAddress(addressHeader: string): string {
    const match = /<([^<>]+)>/.exec(addressHeader);
    return (match ? match[1] : addressHeader).trim();
  }

  private sanitizeHeader(value: string): string {
    return value.replace(/[\r\n]+/g, ' ').trim();
  }

  private dotStuff(body: string): string {
    return body
      .replace(/\r?\n/g, '\r\n')
      .replace(/^\./gm, '..');
  }

  private async sendViaSmtp(cfg: SmtpConfig, input: SendMailInput): Promise<void> {
    const boundary = `examguard_${randomBytes(12).toString('hex')}`;
    const envelopeFrom = this.extractEnvelopeAddress(cfg.from);
    const envelopeTo = this.extractEnvelopeAddress(input.to);
    const encodedSubject = `=?UTF-8?B?${Buffer.from(this.sanitizeHeader(input.subject), 'utf8').toString('base64')}?=`;

    const mimeMessage = [
      `From: ${this.sanitizeHeader(cfg.from)}`,
      `To: ${this.sanitizeHeader(input.to)}`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${randomBytes(12).toString('hex')}@examguard.local>`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      '',
      `--${boundary}`,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(input.text, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trim(),
      '',
      `--${boundary}`,
      'Content-Type: text/html; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(input.html, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n').trim(),
      '',
      `--${boundary}--`,
      '',
    ].join('\r\n');

    await new Promise<void>((resolve, reject) => {
      let settled = false;
      const fail = (err: Error) => {
        if (settled) return;
        settled = true;
        try {
          socket.destroy();
        } catch {
          // ignore
        }
        reject(err);
      };

      const connectOptions = {
        host: cfg.host,
        port: cfg.port,
        autoSelectFamilyAttemptTimeout: 5000,
      };
      let socket: net.Socket | tls.TLSSocket = cfg.secure
        ? tls.connect({ ...connectOptions, servername: cfg.host })
        : net.connect(connectOptions);

      socket.setTimeout(15_000, () => fail(new Error('SMTP connection timed out.')));
      socket.on('error', (err) => fail(err));

      let buffer = '';
      let completedLines: string[] = [];
      let lineWaiters: Array<(line: string) => void> = [];

      const attachListeners = (s: net.Socket | tls.TLSSocket) => {
        s.on('data', (chunk: Buffer) => {
          buffer += chunk.toString('utf8');
          let idx: number;
          while ((idx = buffer.indexOf('\r\n')) !== -1) {
            const line = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            const waiter = lineWaiters.shift();
            if (waiter) {
              waiter(line);
            } else {
              completedLines.push(line);
            }
          }
        });
      };

      attachListeners(socket);

      const readLine = (): Promise<string> =>
        new Promise((res) => {
          const queued = completedLines.shift();
          if (queued !== undefined) {
            res(queued);
          } else {
            lineWaiters.push(res);
          }
        });

      const readResponse = async (): Promise<{ code: number; lines: string[] }> => {
        const lines: string[] = [];
        while (true) {
          const line = await readLine();
          lines.push(line);
          if (line.length >= 4 && line[3] === ' ') {
            return { code: Number(line.slice(0, 3)), lines };
          }
        }
      };

      const sendCommand = async (cmd: string, expectedCodes: number[]) => {
        socket.write(`${cmd}\r\n`);
        const res = await readResponse();
        if (!expectedCodes.includes(res.code)) {
          throw new Error(`SMTP unexpected response ${res.code}: ${res.lines.join(' | ')}`);
        }
        return res;
      };

      (async () => {
        const greeting = await readResponse();
        if (greeting.code !== 220) {
          throw new Error(`SMTP greeting failed (${greeting.code})`);
        }

        let ehlo = await sendCommand('EHLO examguard.local', [250]);
        const supportsStartTls = ehlo.lines.some((l) => l.toUpperCase().includes('STARTTLS'));

        if (!cfg.secure && supportsStartTls) {
          await sendCommand('STARTTLS', [220]);
          const plainSocket = socket;
          plainSocket.removeAllListeners('data');
          buffer = '';
          completedLines = [];
          lineWaiters = [];

          socket = await new Promise<tls.TLSSocket>((resTls, rejTls) => {
            const tlsSock = tls.connect(
              { socket: plainSocket, servername: cfg.host },
              () => resTls(tlsSock),
            );
            tlsSock.on('error', rejTls);
          });
          socket.setTimeout(15_000, () => fail(new Error('SMTP TLS handshake timed out.')));
          socket.on('error', (err) => fail(err));
          attachListeners(socket);
          ehlo = await sendCommand('EHLO examguard.local', [250]);
        }

        if (cfg.user && cfg.password) {
          const authCaps = ehlo.lines.join(' ').toUpperCase();
          if (authCaps.includes('AUTH') && authCaps.includes('LOGIN')) {
            await sendCommand('AUTH LOGIN', [334]);
            await sendCommand(Buffer.from(cfg.user, 'utf8').toString('base64'), [334]);
            await sendCommand(Buffer.from(cfg.password, 'utf8').toString('base64'), [235]);
          } else {
            const plain = Buffer.from(`\u0000${cfg.user}\u0000${cfg.password}`, 'utf8').toString('base64');
            await sendCommand(`AUTH PLAIN ${plain}`, [235]);
          }
        }

        await sendCommand(`MAIL FROM:<${envelopeFrom}>`, [250]);
        await sendCommand(`RCPT TO:<${envelopeTo}>`, [250, 251]);
        await sendCommand('DATA', [354]);
        socket.write(`${this.dotStuff(mimeMessage)}\r\n.\r\n`);
        const dataRes = await readResponse();
        if (dataRes.code !== 250) {
          throw new Error(`SMTP DATA rejected (${dataRes.code}): ${dataRes.lines.join(' | ')}`);
        }
        try {
          await sendCommand('QUIT', [221]);
        } catch {
          // ignore QUIT errors after message acceptance
        }
        if (!settled) {
          settled = true;
          socket.end();
          resolve();
        }
      })().catch((err: Error) => fail(err));
    });
  }
}
