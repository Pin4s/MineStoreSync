import { env } from "../config/env";
import { logPipeline } from "../lib/pipeline-log";
import { RconConfig, sendRconCommand } from "../lib/rcon";
import { tellrawAll } from "../lib/minecraft-text";
import { buildGoalAnnouncement } from "../modules/goalAnnouncement/goalAnnouncement.message";
import { getGoalAnnouncementState } from "../modules/goalAnnouncement/goalAnnouncement.service";

export type GoalAnnounceResult = "cooldown" | "sent"

// Sends the goal progress straight through RCON: no trigger_execution, no command queue, no retry.
// A failure is thrown to the worker, which logs it and only tries again on the next interval.
export async function announceGoalProgress(rconConfig: RconConfig, now: Date): Promise<GoalAnnounceResult> {
    const state = await getGoalAnnouncementState(now)

    if (!state.announce) {
        logPipeline("goal_announce.skipped", { goalCycleId: state.goalCycleId, reason: "goal_cooldown" });
        return "cooldown"
    }

    const component = buildGoalAnnouncement({ percent: state.percent, rewardLabel: env.GOAL_REWARD_LABEL, storeUrl: env.STORE_URL })
    await sendRconCommand(rconConfig, tellrawAll(component))

    logPipeline("goal_announce.sent", { goalCycleId: state.goalCycleId, percent: state.percent });
    return "sent"
}
