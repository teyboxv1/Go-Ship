/**
 * How many messages a build takes. Every phase is one paid message in the user's AI tool
 * (Lovable credits, Claude Code / Codex tokens), so small apps get fewer, fuller phases:
 * - up to 6 screens: foundation → all journeys → finish (3 messages)
 * - up to 12 screens: foundation → 2 journey phases → features → polish (5)
 * - bigger apps: up to 4 journey phases (7)
 */
export function phasePlan(screens: number): { maxJourneyPhases: number; mergeFinish: boolean } {
  if (screens <= 6) return { maxJourneyPhases: 1, mergeFinish: true };
  if (screens <= 12) return { maxJourneyPhases: 2, mergeFinish: false };
  return { maxJourneyPhases: 4, mergeFinish: false };
}
