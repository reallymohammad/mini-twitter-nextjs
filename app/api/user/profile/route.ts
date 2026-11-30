import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";
import { profileSchema } from "@/lib/validators/profile";

export async function PATCH(req: NextRequest) {
  const currentUser = await getCurrentUser();

  // بررسی احراز هویت و عدم حذف نرم حساب
  if (!currentUser || (currentUser as { deletedAt?: Date | null }).deletedAt) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body" },
      { status: 400 }
    );
  }

  const parsed = profileSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid profile data" },
      { status: 400 }
    );
  }

  const {
    fullName,
    bio,
    location,
    website,
    birthDate,
    avatarUrl,
    coverImageUrl,
    isPrivate,
  } = parsed.data;

  // فقط فیلدهایی آپدیت می‌شوند که صراحتاً در درخواست ارسال شده باشند
  const updateData: Record<string, unknown> = {};

  if (fullName !== undefined) updateData.fullName = fullName.trim();
  if (bio !== undefined) updateData.bio = bio ? bio.trim() : null;
  if (location !== undefined) updateData.location = location ? location.trim() : null;
  if (website !== undefined) updateData.website = website ? website.trim() : null;
  if (birthDate !== undefined) {
    updateData.birthDate = birthDate ? new Date(birthDate) : null;
  }
  if (avatarUrl !== undefined) updateData.avatarUrl = avatarUrl || null;
  if (coverImageUrl !== undefined) updateData.coverImageUrl = coverImageUrl || null;
  if (isPrivate !== undefined) updateData.isPrivate = isPrivate;

  // اگر هیچ فیلدی برای آپدیت ارسال نشده باشد
  if (Object.keys(updateData).length === 0) {
    return NextResponse.json(
      { error: "No changes provided" },
      { status: 400 }
    );
  }

  const updated = await prisma.user.update({
    where: { id: currentUser.id },
    data: updateData,
    select: {
      id: true,
      fullName: true,
      username: true,
      bio: true,
      location: true,
      website: true,
      birthDate: true,
      avatarUrl: true,
      coverImageUrl: true,
      isPrivate: true,
    },
  });

  return NextResponse.json(updated);
}
