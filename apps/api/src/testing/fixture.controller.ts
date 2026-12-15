import { Controller, Get, Inject, Injectable, Post } from '@nestjs/common';
import { WaitlistRegisterRequestSchema } from '@go-ship/schemas';
import { z } from 'zod';
import { API_CONFIG } from '../common/di/tokens';
import { ZodBody } from '../common/http/zod-body';
import type { ApiConfig } from '../config/api-config';

/* Test-only routes (never imported by a profile, so never bundled). */

export const FixtureBodySchema = z.strictObject(
  { name: z.string({ error: 'fixture_name_required' }).min(1, { error: 'fixture_name_empty' }) },
  { error: 'fixture_body_invalid' },
);

@Injectable()
export class FixtureGreeter {
  greet(name: string): string {
    return `hello ${name}`;
  }
}

/** Versioned by default: served at /v1/fixture. Injects a token provider and a class provider. */
@Controller('fixture')
export class FixtureController {
  constructor(
    @Inject(API_CONFIG) private readonly config: ApiConfig,
    @Inject(FixtureGreeter) private readonly greeter: FixtureGreeter,
  ) {}

  @Get()
  read(): { profile: string; greeting: string } {
    return { profile: this.config.profile, greeting: this.greeter.greet('fixture') };
  }

  @Post()
  create(@ZodBody(FixtureBodySchema) body: z.output<typeof FixtureBodySchema>): { name: string } {
    return { name: body.name };
  }

  @Post('waitlist-shape')
  waitlistShape(@ZodBody(WaitlistRegisterRequestSchema) body: unknown): { ok: boolean } {
    return { ok: body !== undefined };
  }

  @Get('boom')
  boom(): never {
    throw new Error('internal detail: db password=hunter2');
  }
}
