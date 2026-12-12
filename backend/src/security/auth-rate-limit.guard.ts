import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createHash } from 'node:crypto';
import type { Request, Response } from 'express';

export interface AuthRateLimitOptions {
  bucket: string;
  maxRequests: number;
  windowMs: number;
  keyByBodyField?: string;
}

export const AUTH_RATE_LIMIT_KEY = 'examguard:auth_rate_limit';
export const AuthRateLimit = (options: AuthRateLimitOptions) =>
  SetMetadata(AUTH_RATE_LIMIT_KEY, options);

interface BucketEntry {
  timestamps: number[];
}

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  private readonly store = new Map<string, BucketEntry>();
  private lastPrunedAt = Date.now();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const options = this.reflector.getAllAndOverride<AuthRateLimitOptions | undefined>(
      AUTH_RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!options) return true;

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    const now = Date.now();

    if (now - this.lastPrunedAt > 60_000 || this.store.size > 5_000) {
      this.prune(now);
    }

    const ip = this.extractClientIp(req);
    const bodyObj =
      req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>) : undefined;
    const rawTarget =
      options.keyByBodyField && typeof bodyObj?.[options.keyByBodyField] === 'string'
        ? String(bodyObj[options.keyByBodyField]).trim().toLowerCase()
        : '';

    const keys = [`${options.bucket}:ip:${ip}`];
    if (rawTarget) {
      const targetHash = createHash('sha256').update(rawTarget).digest('hex').slice(0, 24);
      keys.push(`${options.bucket}:target:${targetHash}`);
    }

    let retryAfterSec = 0;
    for (const key of keys) {
      const entry = this.store.get(key) ?? { timestamps: [] };
      const cutoff = now - options.windowMs;
      entry.timestamps = entry.timestamps.filter((ts) => ts > cutoff);
      if (entry.timestamps.length >= options.maxRequests) {
        const oldest = entry.timestamps[0] ?? now;
        retryAfterSec = Math.max(retryAfterSec, Math.ceil((oldest + options.windowMs - now) / 1000));
      }
      this.store.set(key, entry);
    }

    if (retryAfterSec > 0) {
      res.setHeader('Retry-After', String(retryAfterSec));
      throw new HttpException(
        'Too many attempts. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    for (const key of keys) {
      const entry = this.store.get(key)!;
      entry.timestamps.push(now);
    }

    return true;
  }

  private extractClientIp(req: Request): string {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim()) {
      return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
  }

  private prune(now: number): void {
    this.lastPrunedAt = now;
    const maxAge = 60 * 60 * 1000;
    for (const [key, entry] of this.store.entries()) {
      entry.timestamps = entry.timestamps.filter((ts) => now - ts < maxAge);
      if (!entry.timestamps.length) {
        this.store.delete(key);
      }
    }
  }
}
