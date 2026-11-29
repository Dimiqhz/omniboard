import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { isApiDocsEnabled } from './infrastructure/config/api-docs.js';
import { AppConfigError, parseAppConfig } from './infrastructure/config/app-config.js';
import { configureRealtimeApp } from './infrastructure/realtime/configure-realtime-app.js';
import { configureHttpApp } from './presentation/http/configure-http-app.js';

export interface StartApiOptions {
  /** Port that overrides `API_PORT`; 0 selects an ephemeral port. */
  readonly listenPort?: number;
}

/**
 * Starts the API, parsing the config before `NestFactory.create` so Nest does not print a trace or
 * call `process.abort()`. A configuration error writes one line to `errorOutput` and sets
 * `process.exitCode = 1`; other errors are rethrown.
 */
export async function startApi(
  env: Readonly<Record<string, string | undefined>>,
  errorOutput: Pick<NodeJS.WritableStream, 'write'>,
  options: StartApiOptions = {},
): Promise<NestExpressApplication | undefined> {
  let config;
  let docsEnabled;
  try {
    config = parseAppConfig(env);
    docsEnabled = isApiDocsEnabled(env);
  } catch (error) {
    if (error instanceof AppConfigError) {
      errorOutput.write(`${error.message}\n`);
      process.exitCode = 1;
      return undefined;
    }
    throw error;
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configureHttpApp(app, { docsEnabled, config });
  configureRealtimeApp(app, config);
  app.enableShutdownHooks();
  await app.listen(options.listenPort ?? config.apiPort, config.apiHost);
  return app;
}
