-- AlterTable: nick as it came in the most recent webhook; existing players start with the normalized nickname.
ALTER TABLE "players" ADD COLUMN "display_name" TEXT;
UPDATE "players" SET "display_name" = "nickname";
ALTER TABLE "players" ALTER COLUMN "display_name" SET NOT NULL;
