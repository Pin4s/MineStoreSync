import { prisma } from "../../lib/prisma";
import { findCurrentGoalCycle, sumGoalCycle } from "../goalCycles/goalCycles.service";

export type GoalAnnouncementState =
    | { announce: true, percent: number, goalCycleId: string | null }
    | { announce: false, reason: "cooldown", goalCycleId: string }

// Rounded down and capped at 99 while the goal is not reached, so the chat never shows 100%
// for a goal that has not fired yet.
export function goalPercent(totalCents: number, targetCents: number): number {
    return Math.min(99, Math.floor((totalCents * 100) / targetCents))
}

// Read-only view of Rule 2 for the chat announcement. Never creates or changes a cycle.
export async function getGoalAnnouncementState(now: Date): Promise<GoalAnnouncementState> {
    const cycle = await findCurrentGoalCycle(prisma)

    if (!cycle) return { announce: true, percent: 0, goalCycleId: null }

    if (cycle.cooldown_until !== null) {
        if (now < cycle.cooldown_until) return { announce: false, reason: "cooldown", goalCycleId: cycle.id }

        // The next cycle is only created by the next purchase, and it starts empty.
        return { announce: true, percent: 0, goalCycleId: null }
    }

    const totalCents = await sumGoalCycle(cycle, prisma)
    return { announce: true, percent: goalPercent(totalCents, cycle.target_cents), goalCycleId: cycle.id }
}
