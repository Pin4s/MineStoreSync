// Text component format of Minecraft 1.21.5+ (Paper 1.21.11): clicks use `click_event`
// with `action: "open_url"` and `url`. The component is a typed object serialized with JSON.stringify.

type TextColor = "gold" | "yellow" | "green" | "dark_gray" | "gray" | "aqua" | "white"

interface OpenUrlClickEvent {
    action: "open_url"
    url: string
}

export interface TextComponent {
    text: string
    color?: TextColor
    bold?: boolean
    underlined?: boolean
    click_event?: OpenUrlClickEvent
    extra?: TextComponent[]
}

export interface GoalAnnouncementInput {
    percent: number
    rewardLabel: string
    storeUrl?: string
}

const BAR_LENGTH = 20
// Both glyphs come from the bitmap fonts of the default Minecraft font (no unifont fallback).
// The bar uses the same glyph for filled and empty, so every cell has the same width.
const BAR_CELL = "■"
const STAR = "★"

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
    const lines: TextComponent[] = [
        { text: `${STAR} `, color: "yellow" },
        { text: "Meta de apoio", color: "gold", bold: true },
        { text: ` ${STAR}`, color: "yellow" },
        { text: "\n" },
        ...progressBar(percent),
        { text: ` ${percent}%`, color: "yellow", bold: true },
        { text: " → ", color: "gray" },
        { text: `${rewardLabel}!`, color: "white" },
    ]

    if (storeUrl) {
        lines.push(
            { text: "\n" },
            { text: "Apoie o servidor em ", color: "gray" },
            { text: displayUrl(storeUrl), color: "aqua", underlined: true, click_event: { action: "open_url", url: storeUrl } },
        )
    }

    return { text: "", extra: lines }
}

export function toTellrawCommand(component: TextComponent): string {
    return `tellraw @a ${JSON.stringify(component)}`
}
