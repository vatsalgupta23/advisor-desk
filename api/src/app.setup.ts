import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';

export const MAX_QUERY_CHARS = 10_000;

/** Everything main.ts applies to the app before listening; shared with the e2e harness. */
export function configureApp(app: NestExpressApplication): void {
  const config = app.get(ConfigService);
  const isProd = config.get<string>('NODE_ENV') === 'production';

  // Behind one reverse proxy (the Next.js server or a load balancer), take the client IP from the
  // last X-Forwarded-For hop so rate limits apply per visitor. Off by default: trusting the header
  // without a proxy would let anyone pick their own IP.
  if (config.get<boolean>('TRUST_PROXY') === true) app.set('trust proxy', 1);

  // Runs class-validator rules on every @InputType before resolvers see the data.
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  // Security headers. CSP stays off in dev because GraphiQL loads inline scripts.
  app.use(helmet({ contentSecurityPolicy: isProd }));
  // 512kb leaves room for a 100 000-character CSV once JSON-escaped (newlines and quotes double in size).
  app.useBodyParser('json', { limit: '512kb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: true });
  // The body limit above is only for variables (a CSV). The query document itself stays small.
  app.use((req: Request, res: Response, next: NextFunction) => {
    const body: unknown = req.body;
    const docs = Array.isArray(body) ? body : [body];
    const tooLong = docs.some(
      (d) =>
        typeof (d as { query?: unknown } | null)?.query === 'string' &&
        (d as { query: string }).query.length > MAX_QUERY_CHARS,
    );
    if (!tooLong) return next();
    res.status(400).json({
      errors: [
        {
          message: `The query is too long. Send values as variables; the limit is ${MAX_QUERY_CHARS} characters.`,
          extensions: { code: 'BAD_USER_INPUT' },
        },
      ],
    });
  });

  // Allow the configured web origins (CORS_ORIGINS) to call the API from the browser.
  app.enableCors({ origin: config.get<string[]>('CORS_ORIGINS') });
}
