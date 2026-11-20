import { createFakeAiClient, type AiClient } from '@go-ship/ai';
import type { BuildSpecContent } from '@go-ship/schemas';
import { grillUntil, startAndRefine, type Call } from './client';

/** Phase 2 test setup: a barber booking app with a fixed spec, planned up to Tech Stack accept. */
export const barberSpec = (): BuildSpecContent => ({
  entities: [
    {
      name: 'Barber',
      description: 'A barber',
      fields: [{ name: 'name', type: 'string', notes: '' }],
      relations: [],
      sampleCount: 4,
      sampleExamples: [],
    },
    {
      name: 'Appointment',
      description: 'A booked slot',
      fields: [
        { name: 'barber', type: 'Barber id', notes: '' },
        { name: 'startsAt', type: 'date time', notes: '' },
        { name: 'status', type: 'enum(pending|confirmed|cancelled)', notes: '' },
      ],
      relations: ['Appointment → Barber'],
      sampleCount: 10,
      sampleExamples: [],
    },
  ],
  roles: [
    { name: 'Customer', description: 'Books a slot', can: ['book'], cannot: [] },
    { name: 'Barber', description: 'Works the chair', can: ['confirm'], cannot: [] },
  ],
  screens: [],
  rules: [
    {
      id: 'R1',
      feature: 'Booking',
      given: 'a slot is taken',
      when: 'another customer books it',
      then: 'the booking is refused',
      edgeCases: [],
      source: 'user',
      screens: [],
    },
  ],
});

export const counted = (n: { spec: number; draft: number }): AiClient => {
  const fake = createFakeAiClient();
  return {
    ...fake,
    async buildSpec() {
      n.spec++;
      return barberSpec();
    },
    async contractDraft(i) {
      n.draft++;
      return fake.contractDraft(i);
    },
  };
};

/** A barber project through Tech Stack. `tool`/`prefer` steer the backend stack Go Ship picks. */
export async function planned(call: Call, o: { tool?: string; prefer?: string } = {}) {
  const id = await startAndRefine(
    call,
    'A barber shop app: customers sign in and book a barber and a time slot; barbers confirm appointments.',
  );
  await grillUntil(call, id);
  await call('continue_to_tech_stack', { projectId: id, acknowledge: true });
  for (const [q, v] of [
    ['maturity', 'mvp'],
    ['scale', 'lt100'],
    ['budget', 'free'],
    ['tool', o.tool ?? 'lovable'],
    ['preferences', o.prefer ? 'preferred' : 'recommend'],
  ])
    await call('tech_answer', {
      projectId: id,
      questionId: q,
      value: v,
      ...(q === 'preferences' && o.prefer ? { detail: o.prefer } : {}),
    });
  await call('tech_continue', { projectId: id });
  await call('tech_accept', { projectId: id });
  return id;
}
