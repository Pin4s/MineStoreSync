import { Prisma } from "../../generated/prisma/browser";
import { prisma } from "../../lib/prisma";

// The normalized (lowercase) nickname is the player's identity; the display name keeps the nick
// exactly as it came in the most recent processed webhook.
export async function findOrCreatePlayerByNickname(playernickname = "", db: Prisma.TransactionClient = prisma) {
    const normalized = playernickname.toLowerCase()
    return db.player.upsert({
        where: { nickname: normalized },
        update: { displayName: playernickname },
        create: { nickname: normalized, displayName: playernickname }
    })
}

const NICKNAME_REGEX = /^[A-Za-z0-9_]{3,16}$/

export function isValidNickname(nickname: string) {
    return NICKNAME_REGEX.test(nickname)
}