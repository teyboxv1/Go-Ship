import type { BackendContractContent } from '@go-ship/schemas';
import { describe, expect, it } from 'vitest';
import { CONTRACT_COMPILER_VERSION } from './contract';
import { structureDelta } from './structure-delta';
import { compileSample } from './test-compile';
import { barber } from './test-fixtures';
import { UPGRADE_STRUCTURE_HOLD, upgradeContract } from './upgrade';
import { contractBlocked } from './validate';

/* The C1 checkpoint B guard: a compiler upgrade that would change a deployed structure is held. */

const c = compileSample(barber);
const older = (x: BackendContractContent): BackendContractContent => ({
  ...x,
  compilerVersion: 'b5.5',
});

describe('structure guard before checkpoint C', () => {
  it('a compiler upgrade with the same structure is not held', () => {
    const { content } = upgradeContract(older(c), 3, c);
    expect(content.validation.some((f) => f.code === UPGRADE_STRUCTURE_HOLD)).toBe(false);
  });

  it('a compiler upgrade that would change a column is held and blocks the pack', () => {
    const next = {
      ...c,
      entities: c.entities.map((e) =>
        e.name === 'Appointment'
          ? {
              ...e,
              fields: e.fields.map((f) =>
                f.name === 'startsAt' ? { ...f, nullable: !f.nullable } : f,
              ),
            }
          : e,
      ),
    };
    expect(structureDelta(c, next)).toHaveLength(2);
    const { content } = upgradeContract(older(c), 3, next);
    const hold = content.validation.find((f) => f.code === UPGRADE_STRUCTURE_HOLD);
    expect(hold).toMatchObject({ status: 'failed', subject: '3' });
    expect(hold!.message).toContain(`compiler ${CONTRACT_COMPILER_VERSION}`);
    expect(hold!.message).toContain('appointments.starts_at');
    expect(contractBlocked(content)).toContainEqual(hold);
  });

  it('a new AI draft of the same compiler is not an upgrade: user changes are pass 11 as before', () => {
    const next = { ...c, entities: c.entities.filter((e) => e.name !== 'Barber') };
    const { content } = upgradeContract(c, 3, next);
    expect(content.validation.some((f) => f.code === UPGRADE_STRUCTURE_HOLD)).toBe(false);
  });
});
