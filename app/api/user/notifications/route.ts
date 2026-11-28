import { NextRequest, NextResponse } from "next/server";
import { NotificationFilterLevel } from "@prisma/client";

import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/session";

const settingKeys = [
  "notifyLikesFilter",
  "notifyRepliesFilter",
  "notifyFollowsFilter",
  "notifyMentionsFilter",
  "notifyMessagesFilter",
  "notifyRepostsFilter",
  "notifyQuotesFilter",
] as const;

type SettingKey = (typeof settingKeys)[number];

const settingsSelect = {
  notifyLikesFilter: true,
  notifyRepliesFilter: true,
  notifyFollowsFilter: true,
  notifyMentionsFilter: true,
  notifyMessagesFilter: true,
  notifyRepostsFilter: true,
  notifyQuotesFilter: true,
} as const;

const defaultSettings: Record<SettingKey, NotificationFilterLevel> = {
  notifyLikesFilter: "EVERYONE",
  notifyRepliesFilter: "EVERYONE",
  notifyFollowsFilter: "EVERYONE",
  notifyMentionsFilter: "EVERYONE",
  notifyMessagesFilter: "EVERYONE",
  notifyRepostsFilter: "EVERYONE",
  notifyQuotesFilter: "EVERYONE",
};

function isSettingKey(value: unknown): value is SettingKey {
  return settingKeys.some((key) => key === value);
}

function isNotificationFilterLevel(
  value: unknown,
): value is NotificationFilterLevel {
  return (
    value === "EVERYONE" ||
    value === "FOLLOWING" ||
    value === "VERIFIED" ||
    value === "NONE"
  );
}

export async function GET() {
  try {
    const user = await getCurrentUser();

    if (!user || user.deletedAt) {
      return NextResponse.json(
        { error: "UNAUTHORIZED" },
        { status: 401 },
      );
    }

    const settings = await prisma.userSettings.findUnique({
      where: { userId: user.id },
      select: settingsSelect,
    });

    return NextResponse.json(
      { settings: settings ?? defaultSettings },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    console.error("Failed to read notification settings:", error);

    return NextResponse.json(
      { error: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const user = await getCurrentUser();

    if (!user || user.deletedAt) {
      return NextResponse.json(
        { error: "UNAUTHORIZED" },
        { status: 401 },
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "INVALID_JSON" },
        { status: 400 },
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { error: "INVALID_BODY" },
        { status: 400 },
      );
    }

    const payload = body as Record<string, unknown>;
    const { key, value } = payload;

    if (
      Object.keys(payload).length !== 2 ||
      !isSettingKey(key) ||
      !isNotificationFilterLevel(value)
    ) {
      return NextResponse.json(
        { error: "INVALID_SETTING" },
        { status: 400 },
      );
    }

    const data: Partial<Record<SettingKey, NotificationFilterLevel>> = {};
    data[key] = value;

    const settings = await prisma.userSettings.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        ...data,
      },
      update: data,
      select: settingsSelect,
    });

    return NextResponse.json(
      { settings },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch (error) {
    console.error("Failed to update notification settings:", error);

    return NextResponse.json(
      { error: "INTERNAL_ERROR" },
      { status: 500 },
    );
  }
}
