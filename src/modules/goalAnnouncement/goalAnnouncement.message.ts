import { BAR_CELL, highlight, link, message, muted, NEWLINE, plain, reward, TextComponent, title } from "../../lib/minecraft-text";

export interface GoalAnnouncementInput {
    percent: number
    rewardLabel: string
    storeUrl?: string
}

const BAR_LENGTH = 20

// The bar uses the same glyph for filled and empty, so every cell has the same width.
function progressBar(percent: number): TextComponent[] {
    const filled = Math.floor((percent * BAR_LENGTH) / 100)
    return [
        { text: BAR_CELL.repeat(filled), color: "green" },
        { text: BAR_CELL.repeat(BAR_LENGTH - filled), color: "dark_gray" },
    ]
}

// "https://loja.exemplo.com/" → "loja.exemplo.com"
function displayUrl(url: string) {
    return url.replace(/^https?:\/\//, "").replace(/\/$/, "")
}

export function buildGoalAnnouncement({ percent, rewardLabel, storeUrl }: GoalAnnouncementInput): TextComponent {
    const parts: TextComponent[] = [
        title("Meta de apoio"),
        NEWLINE,
        ...progressBar(percent),
        highlight(` ${percent}%`),
        muted(" → "),
        reward(rewardLabel),
        plain("!"),
    ]

    if (storeUrl) parts.push(NEWLINE, muted("Apoie o servidor em "), link(displayUrl(storeUrl), storeUrl))

    return message(...parts)
}
