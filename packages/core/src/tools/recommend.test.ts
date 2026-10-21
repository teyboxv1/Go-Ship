import { describe, expect, it } from 'vitest';
import { toolProfiles } from '@go-ship/content';
import { recommendTool } from './recommend';

describe('recommendTool', () => {
  it('recommends an app builder for non-technical users', () => {
    const r = recommendTool(toolProfiles, {
      projectType: 'landing-page',
      expertise: 'non-technical',
    });
    expect(['lovable', 'base44', 'replit']).toContain(r.toolId);
    expect(r.reason).toMatch(/Recommended because/);
    expect(r.alternatives).toHaveLength(2);
  });

  it('recommends a code agent for vibe coders who want code ownership', () => {
    const r = recommendTool(toolProfiles, {
      projectType: 'web-app',
      expertise: 'vibe-coder',
      wantsCodeOwnership: true,
    });
    expect(['claude-code', 'cursor', 'codex']).toContain(r.toolId);
  });
});
