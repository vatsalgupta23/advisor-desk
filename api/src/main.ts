import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Runs class-validator rules on every @InputType before resolvers see the data.
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));

  // Allow the Next.js app (port 3000) to call the API from the browser.
  app.enableCors({ origin: ['http://localhost:3000'] });

  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  Logger.log(`GraphQL API ready at http://localhost:${port}/graphql`, 'Bootstrap');
}
bootstrap();
