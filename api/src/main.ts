import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  // Runs class-validator rules on every @InputType before resolvers see the data.
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  const config = app.get(ConfigService);
  const isProd = config.get<string>('NODE_ENV') === 'production';

  // Security headers. CSP stays off in dev because GraphiQL loads inline scripts.
  app.use(helmet({ contentSecurityPolicy: isProd }));
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('urlencoded', { limit: '100kb', extended: true });
  app.enableShutdownHooks();

  // Allow the configured web origins (CORS_ORIGINS) to call the API from the browser.
  app.enableCors({ origin: config.get<string[]>('CORS_ORIGINS') });

  const port = config.get<number>('PORT') ?? 4000;
  await app.listen(port);
  Logger.log(`GraphQL API ready at http://localhost:${port}/graphql`, 'Bootstrap');
}
bootstrap();
