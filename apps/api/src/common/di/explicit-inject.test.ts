import { Inject, Injectable, Module } from '@nestjs/common';
import { ModuleRef, ModulesContainer } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { FixtureController, FixtureGreeter } from '../../testing/fixture.controller';
import { createTestApp } from '../../testing/test-app';
import { API_CONFIG } from './tokens';

/*
 * M3B toolchain spike, kept as a regression test (ADR-005, api plan §3.4): the build and the
 * tests emit no decorator metadata, so injection works only through explicit @Inject tokens.
 */
const SELF_DECLARED = 'self:paramtypes';

/** Classes with more constructor parameters than explicit @Inject tokens. */
function classesMissingInject(container: ModulesContainer): string[] {
  const missing: string[] = [];
  for (const module of container.values()) {
    const wrappers = [...module.providers.entries(), ...module.controllers.entries()];
    for (const [token, { metatype, inject }] of wrappers) {
      if (typeof metatype !== 'function' || metatype.length === 0) continue;
      // Factory providers list their deps in `inject`; ModuleRef is Nest's per-module helper.
      if (inject || token === ModuleRef) continue;
      // Nest's own classes are compiled with metadata; ours never are.
      if (Reflect.getMetadata('design:paramtypes', metatype) !== undefined) continue;
      const declared: unknown[] = Reflect.getMetadata(SELF_DECLARED, metatype) ?? [];
      if (declared.length < metatype.length) missing.push(metatype.name);
    }
  }
  return missing;
}

describe('dependency injection without decorator metadata', () => {
  let app: NestFastifyApplication;
  beforeAll(async () => {
    app = await createTestApp({ controllers: [FixtureController], providers: [FixtureGreeter] });
  });
  afterAll(() => app.close());

  it('emits no design:paramtypes metadata for our classes', () => {
    expect(Reflect.getMetadata('design:paramtypes', FixtureController)).toBeUndefined();
  });

  it('resolves a token provider and a class provider through @Inject', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/fixture' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ profile: 'public', greeting: 'hello fixture' });
    expect(app.get(API_CONFIG)).toMatchObject({ profile: 'public' });
  });

  it('every provider and controller of ours declares an @Inject for each constructor parameter', () => {
    expect(classesMissingInject(app.get(ModulesContainer))).toEqual([]);
  });

  it('a constructor parameter without @Inject is caught by that check', async () => {
    @Injectable()
    class Forgetful {
      constructor(readonly greeter: FixtureGreeter) {}
    }
    @Injectable()
    class Careful {
      constructor(@Inject(FixtureGreeter) readonly greeter: FixtureGreeter) {}
    }
    @Module({ providers: [FixtureGreeter, Forgetful, Careful] })
    class Fixture {}
    const ref = await Test.createTestingModule({ imports: [Fixture] }).compile();
    expect(ref.get(Careful).greeter).toBeInstanceOf(FixtureGreeter);
    // Without metadata Nest silently passes nothing: the bug the convention check exists for.
    expect(ref.get(Forgetful).greeter).toBeUndefined();
    expect(classesMissingInject(ref.get(ModulesContainer))).toEqual(['Forgetful']);
    await ref.close();
  });
});
