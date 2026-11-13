// Typed builder for Minecraft text components, in the 1.21.5+ format (Paper 1.21.11): clicks use
// `click_event` with `action: "open_url"` and `url`. Components are plain objects serialized with
// JSON.stringify, never JSON built by string concatenation.
//
// One visual identity for every message the system shows in chat:
//   - the same yellow star prefix;
//   - gold bold for the event title ("Meta de apoio", "Top Apoiador do mês");
//   - yellow bold for the highlight (player name, percentage);
//   - green for what the players gain (rewards, filled progress);
//   - white for the sentence, gray for secondary text.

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

// Both glyphs come from the bitmap fonts of the default Minecraft font (no unifont fallback).
const STAR = "★"
export const BAR_CELL = "■"

export const NEWLINE: TextComponent = { text: "\n" }

export function prefix(): TextComponent {
    return { text: `${STAR} `, color: "yellow" }
}

export function title(text: string): TextComponent {
    return { text, color: "gold", bold: true }
}

export function highlight(text: string): TextComponent {
    return { text, color: "yellow", bold: true }
}

export function reward(text: string): TextComponent {
    return { text, color: "green" }
}

export function plain(text: string): TextComponent {
    return { text, color: "white" }
}

export function muted(text: string): TextComponent {
    return { text, color: "gray" }
}

export function link(label: string, url: string): TextComponent {
    return { text: label, color: "aqua", underlined: true, click_event: { action: "open_url", url } }
}

// A message is the star prefix followed by its parts.
export function message(...parts: TextComponent[]): TextComponent {
    return { text: "", extra: [prefix(), ...parts] }
}

export function tellrawAll(component: TextComponent): string {
    return `tellraw @a ${JSON.stringify(component)}`
}
