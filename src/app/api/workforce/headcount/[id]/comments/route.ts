import { NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requireUserContext } from "@/lib/server-auth";
import { jsonSuccess, jsonError, handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

async function ensureCommentsTable() {
  await prisma.$executeRawUnsafe(`
    CREATE TABLE IF NOT EXISTS "WorkforceHeadcountComment" (
      "id" TEXT NOT NULL PRIMARY KEY,
      "headcountId" TEXT NOT NULL,
      "organizationId" TEXT NOT NULL,
      "authorId" TEXT NOT NULL,
      "authorName" TEXT NOT NULL,
      "authorRole" TEXT,
      "message" TEXT NOT NULL,
      "createdAt" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT "WorkforceHeadcountComment_headcountId_fkey" FOREIGN KEY ("headcountId") REFERENCES "WorkforceHeadcount" ("id") ON DELETE CASCADE ON UPDATE CASCADE
    )
  `);
}

const createCommentSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Please enter a comment")
    .max(1000, "Comment cannot exceed 1000 characters"),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserContext(req);
    const { id } = await context.params;

    const headcount = await prisma.workforceHeadcount.findFirst({
      where: { id, organizationId: user.organizationId },
      select: { id: true },
    });
    if (!headcount) {
      return jsonError("Headcount record not found", "NOT_FOUND", 404);
    }

    await ensureCommentsTable();

    const comments = await prisma.workforceHeadcountComment.findMany({
      where: { headcountId: id, organizationId: user.organizationId },
      orderBy: { createdAt: "asc" },
    });

    return jsonSuccess({ comments });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireUserContext(req);
    const { id } = await context.params;

    const headcount = await prisma.workforceHeadcount.findFirst({
      where: { id, organizationId: user.organizationId },
      select: { id: true },
    });
    if (!headcount) {
      return jsonError("Headcount record not found", "NOT_FOUND", 404);
    }

    const body = await req.json();
    const parsed = createCommentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError(
        parsed.error.issues[0]?.message || "Invalid comment payload",
        "BAD_REQUEST",
        400
      );
    }

    await ensureCommentsTable();

    const comment = await prisma.workforceHeadcountComment.create({
      data: {
        headcountId: id,
        organizationId: user.organizationId,
        authorId: user.userId,
        authorName: user.name || "User",
        authorRole: user.role || null,
        message: parsed.data.message,
      },
    });

    return jsonSuccess({ comment }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
