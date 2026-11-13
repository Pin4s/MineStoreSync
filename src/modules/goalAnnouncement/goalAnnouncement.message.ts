import { BAR_CELL, body, highlight, link, MessageLine, messageBlock, muted, TextComponent } from "../../lib/minecraft-text";

export interface GoalAnnouncementInput {
    percent: number
    rewardLabel: string
    storeUrl?: string
}

const BAR_LENGTH = 20

// The bar uses the same glyph for filled and empty, so every cell has the same width.
// The empty part is dark gray on purpose: it is the track of the bar, not text.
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
    const lines: MessageLine[] = [
        [...progressBar(percent), highlight(` ${percent}%`)],
        [body("Ao bater: "), highlight(rewardLabel)],
    ]

    if (storeUrl) lines.push([muted("Apoie o servidor em "), link(displayUrl(storeUrl), storeUrl)])

    return messageBlock({ color: "aqua", title: "META DE APOIO", lines })
}
