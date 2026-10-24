import { DomainError } from '@go-ship/core';
import { ProvideAiResultInputSchema } from '@go-ship/schemas';
import type { ServiceContext } from './context';
import { logged, parseInput } from './shared';

type HostCapable = { provideResult: (id: string, result: unknown) => { task: string } };
const isHost = (ai: unknown): ai is HostCapable =>
  typeof (ai as Partial<HostCapable>).provideResult === 'function';

/** Host mode: store the assistant's answer so the repeated call can continue. */
export function provideAiResult(ctx: ServiceContext, raw: unknown) {
  const input = parseInput(ProvideAiResultInputSchema, raw);
  return logged(
    ctx,
    {
      stage: 'ai',
      action: 'provide_ai_result',
      projectId: null,
      input: { requestId: input.requestId },
    },
    () => {
      if (!isHost(ctx.ai))
        throw new DomainError(
          'INVALID_STATE',
          'Host mode is off (GO_SHIP_AI_PROVIDER is not "host")',
        );
      const { task } = ctx.ai.provideResult(input.requestId, input.result);
      return {
        accepted: true,
        task,
        next: 'Repeat your previous Go Ship call with the same arguments.',
      };
    },
  );
}
