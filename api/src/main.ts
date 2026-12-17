import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Runs class-validator rules on every @InputType before resolvers see the data.
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  const config = app.get(ConfigService);

  // Allow the configured web origins (CORS_ORIGINS) to call the API from the browser.
  app.enableCors({ origin: config.get<string[]>('CORS_ORIGINS') });

  const port = config.get<number>('PORT') ?? 4000;
  await app.listen(port);
  Logger.log(`GraphQL API ready at http://localhost:${port}/graphql`, 'Bootstrap');
}
bootstrap();
