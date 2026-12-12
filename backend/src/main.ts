import 'reflect-metadata';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json, urlencoded, type NextFunction, type Request, type Response } from 'express';
import { join, resolve } from 'node:path';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppModule } from './app.module';

/**
 * Permit configured frontend origins in every environment. During local
 * development, also permit Vite/preview running from a private LAN IPv4 host
 * so phones and other computers on the same network can use the app.
 * Production remains restricted to FRONTEND_URL.
 */
function isPrivateIpv4(hostname: string): boolean {
  const parts = hostname.split('.');
  if (parts.length !== 4 || parts.some((part) => !/^\d{1,3}$/.test(part))) return false;

  const octets = parts.map(Number);
  if (octets.some((part) => part < 0 || part > 255)) return false;

  return (
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  );
}

function isLocalDevelopmentOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    // Vite development server and Vite preview. Add another port to
    // FRONTEND_URL explicitly if your frontend uses a different port.
    if (!['5173', '5174', '4173'].includes(url.port)) return false;

    const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname === '::1' ||
      isPrivateIpv4(hostname)
    );
  } catch {
    return false;
  }
}

async function bootstrap(): Promise<void> {
  // Disable Nest's default 100 KB body parser limit: profile photos are
  // submitted as base64 JSON and can be slightly over 4 MB.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.use(json({ limit: '5mb' }));
  app.use(urlencoded({ extended: true, limit: '5mb' }));
  const config = app.get(ConfigService);
  const frontendUrl = config.get<string>('FRONTEND_URL', 'http://localhost:5173');
  const allowedOrigins = new Set(
    frontendUrl.split(',').map((value) => value.trim()).filter(Boolean),
  );
  const isDevelopment = config.get<string>('NODE_ENV', 'development') !== 'production';

  app.setGlobalPrefix('api');
  app.use(
    helmet({
      hsts: { maxAge: 63072000, includeSubDomains: true, preload: true },
    }),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!isDevelopment && req.headers['x-forwarded-proto'] === 'http') {
      res.redirect(301, `https://${req.headers.host}${req.url}`);
      return;
    }
    res.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(cookieParser());

  // Profile photos are written by UsersService to this same uploads root.
  // They are public image assets so the browser can display the returned URL.
  const uploadsRoot = config.get<string>('UPLOADS_DIR') || join(process.cwd(), 'uploads');
  app.useStaticAssets(resolve(uploadsRoot), {
    prefix: '/uploads/',
    index: false,
    setHeaders: (response) => {
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      // Each new upload receives a unique filename, so long caching is safe.
      response.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    },
  });
  app.enableCors({
    origin: (origin, callback) => {
      // Requests without an Origin header (for example, curl) are not browser
      // cross-origin requests and should remain usable for local diagnostics.
      if (!origin) return callback(null, true);

      const allowed = allowedOrigins.has(origin) ||
        (isDevelopment && isLocalDevelopmentOrigin(origin));
      callback(null, allowed);
    },
    credentials: true,
  });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
  app.enableShutdownHooks();

  const port = Number(config.get('PORT', 3000));
  await app.listen(port, '0.0.0.0');
  console.log(`ExamGuard API listening on http://localhost:${port}/api`);
}

void bootstrap();
