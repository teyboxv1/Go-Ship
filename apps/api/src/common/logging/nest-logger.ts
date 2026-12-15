import type { LoggerService } from '@nestjs/common';
import type { FastifyBaseLogger } from 'fastify';

const contextOf = (params: readonly unknown[]): string | undefined => {
  const last = params.at(-1);
  return typeof last === 'string' ? last : undefined;
};

const text = (message: unknown): string =>
  typeof message === 'string'
    ? message
    : message instanceof Error
      ? message.message
      : JSON.stringify(message);

/** Sends Nest's own log lines (bootstrap, route mapping, errors) to the Fastify pino logger. */
export class PinoNestLogger implements LoggerService {
  constructor(private readonly pino: FastifyBaseLogger) {}

  log(message: unknown, ...params: unknown[]): void {
    this.pino.info({ context: contextOf(params) }, text(message));
  }
  error(message: unknown, ...params: unknown[]): void {
    this.pino.error({ context: contextOf(params) }, text(message));
  }
  warn(message: unknown, ...params: unknown[]): void {
    this.pino.warn({ context: contextOf(params) }, text(message));
  }
  debug(message: unknown, ...params: unknown[]): void {
    this.pino.debug({ context: contextOf(params) }, text(message));
  }
  verbose(message: unknown, ...params: unknown[]): void {
    this.pino.trace({ context: contextOf(params) }, text(message));
  }
  fatal(message: unknown, ...params: unknown[]): void {
    this.pino.fatal({ context: contextOf(params) }, text(message));
  }
}
