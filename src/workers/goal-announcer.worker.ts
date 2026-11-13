import { announceGoalProgress } from "./goal-announcer.processor";
import { RconConfig } from "../lib/rcon";
import { logPipeline, logPipelineError } from "../lib/pipeline-log";

export class GoalAnnouncerWorker {
    private isRunning = false
    private timer?: ReturnType<typeof setTimeout>;

    constructor(private readonly rconConfig: RconConfig, private readonly intervalMinutes: number) { }

    // The first announcement goes out one interval after start, so restarts do not spam the chat.
    public start(): void {
        if (this.isRunning) return

        this.isRunning = true
        logPipeline("goal_announce.worker_started", { intervalMinutes: this.intervalMinutes });
        this.schedule()
    }

    private schedule() {
        this.timer = setTimeout(() => {
            void this.announce()
        }, this.intervalMinutes * 60_000)
    }

    private async announce(): Promise<void> {
        try {
            await announceGoalProgress(this.rconConfig, new Date())
        } catch (error) {
            logPipelineError("goal_announce.failed", error)
        } finally {
            if (this.isRunning) this.schedule()
        }
    }

    public stop() {
        this.isRunning = false
        if (this.timer) clearTimeout(this.timer)
        logPipeline("goal_announce.worker_stopped");
    }
}
