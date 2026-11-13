// Typed builder for Minecraft text components, in the 1.21.5+ format (Paper 1.21.11): clicks use
// `click_event` with `action: "open_url"` and `url`. Components are plain objects serialized with
// JSON.stringify, never JSON built by string concatenation.
//
// Every message the system shows in chat is the same structured block:
//
//   ────────────────────────────────   separator, in the event color
//    ◆ EVENT TITLE                     the only bold text, in the event color
//    message line                      light colors: white body, highlights in yellow (not bold)
//    message line (optional)
//   ────────────────────────────────
//
// Every glyph used here comes from the bitmap fonts of the default Minecraft font (ascii.png,
// nonlatin_european.png), never from the unifont fallback, so they all share the same style.

type TextColor = "green" | "gold" | "aqua" | "light_purple" | "yellow" | "white" | "gray" | "dark_gray"

export type EventColor = Extract<TextColor, "green" | "gold" | "aqua" | "light_purple">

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

export type MessageLine = TextComponent[]

// The default chat is 320 px wide (chat width 100%, in GUI pixels; GUI scale 2 fits it on an
// 854x480 window). "─" is 8 px wide plus 1 px of spacing = 9 px per cell, measured on ascii.png.
// 32 cells = 288 px, leaving 32 px (10%) of margin so the separator never wraps.
const CHAT_WIDTH_PX = 320
const SEPARATOR_MARGIN_PX = 32
const SEPARATOR_CELL = "─"
const SEPARATOR_CELL_PX = 9
export const SEPARATOR_LENGTH = Math.floor((CHAT_WIDTH_PX - SEPARATOR_MARGIN_PX) / SEPARATOR_CELL_PX)

const TITLE_ICON = "◆"
export const BAR_CELL = "■"

const NEWLINE: TextComponent = { text: "\n" }
// Lines start with one space, so the content sits slightly inside the separators.
const INDENT: TextComponent = { text: " " }

export function body(text: string): TextComponent {
    return { text, color: "white" }
}

// Player nick and values: highlight color, never bold (only the title is bold).
export function highlight(text: string): TextComponent {
    return { text, color: "yellow" }
}

export function muted(text: string): TextComponent {
    return { text, color: "gray" }
}

export function link(label: string, url: string): TextComponent {
    return { text: label, color: "aqua", underlined: true, click_event: { action: "open_url", url } }
}

function separator(color: EventColor): TextComponent {
    return { text: SEPARATOR_CELL.repeat(SEPARATOR_LENGTH), color }
}

export interface MessageBlock {
    color: EventColor
    title: string
    lines: MessageLine[]
}

export function messageBlock({ color, title, lines }: MessageBlock): TextComponent {
    return {
        text: "",
        extra: [
            separator(color),
            NEWLINE,
            INDENT, { text: `${TITLE_ICON} `, color }, { text: title, color, bold: true },
            ...lines.flatMap(line => [NEWLINE, INDENT, ...line]),
            NEWLINE,
            separator(color),
        ],
    }
}

// Text markup for message lines written outside the code (command profiles): "[[text]]" becomes a
// highlight, the rest is body text. "Você recebeu [[10 diamantes]]!" → body, highlight, body.
const HIGHLIGHT_MARKUP = /\[\[(.+?)\]\]/g

export function markupLine(line: string): MessageLine {
    const parts: MessageLine = []
    let last = 0

    for (const match of line.matchAll(HIGHLIGHT_MARKUP)) {
        if (match.index > last) parts.push(body(line.slice(last, match.index)))
        parts.push(highlight(match[1]))
        last = match.index + match[0].length
    }
    if (last < line.length) parts.push(body(line.slice(last)))

    return parts
}

// `target` is a selector or a player name ("@a", "{player}" before it is replaced).
export function tellraw(target: string, component: TextComponent): string {
    return `tellraw ${target} ${JSON.stringify(component)}`
}

export function tellrawAll(component: TextComponent): string {
    return tellraw("@a", component)
}
