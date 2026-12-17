import { NextRequest, NextResponse } from "next/server";

import cloudinary from "@/lib/cloudinary";
import { getCurrentUser } from "@/lib/session";
import { readAccountSession } from "@/lib/session/guards/accountGuard";
import { getCurrentUserById } from "@/lib/session";

export const runtime = "nodejs";

type UploadType = "avatar" | "cover" | "post";

function authErrorResponse(status: string) {
  switch (status) {
    case "UNAUTHENTICATED":
    case "REAUTH_REQUIRED":
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 },
      );

    case "ACCOUNT_MISMATCH":
      return NextResponse.json(
        { error: "Account mismatch" },
        { status: 404 },
      );

    case "ROTATION_IN_PROGRESS":
    case "INSTALLATION_CONFLICT":
      return NextResponse.json(
        { error: "Session temporarily unavailable", code: status },
        { status: 409 },
      );

    case "TEMPORARY_ERROR":
      return NextResponse.json(
        { error: "Session temporarily unavailable" },
        { status: 503 },
      );

    default:
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401 },
      );
  }
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();

    const file = form.get("file");
    const type = form.get("type");
    const accountId = form.get("accountId");

    if (!(file instanceof File) || typeof type !== "string") {
      return NextResponse.json(
        { error: "Missing file or type" },
        { status: 400 },
      );
    }

    if (!["avatar", "cover", "post"].includes(type)) {
      return NextResponse.json(
        { error: "Invalid upload type" },
        { status: 400 },
      );
    }

    const uploadType = type as UploadType;

    if (!file.type.startsWith("image/")) {
      return NextResponse.json(
        { error: "Only image files are allowed" },
        { status: 400 },
      );
    }

    if (uploadType === "post" && file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: "File size exceeds the allowed limit" },
        { status: 400 },
      );
    }

    let userId: string;

    if (accountId !== null) {
      if (
        typeof accountId !== "string" ||
        accountId.length === 0
      ) {
        return NextResponse.json(
          { error: "Invalid account ID" },
          { status: 400 },
        );
      }

      const auth = await readAccountSession(accountId);

      if (auth.status !== "AUTHENTICATED") {
        return authErrorResponse(auth.status);
      }

      userId = auth.session.userId;
    } else {
      if (uploadType === "post") {
        return NextResponse.json(
          { error: "Account ID is required for post uploads" },
          { status: 400 },
        );
      }

      const user = await getCurrentUser();

      if (!user) {
        return NextResponse.json(
          { error: "Unauthorized" },
          { status: 401 },
        );
      }

      userId = user.id;
    }

    const user = await getCurrentUserById(userId);

    if (!user) {
      return NextResponse.json(
        { error: "User not found" },
        { status: 401 },
      );
    }

    const transformation =
      uploadType === "avatar"
        ? [
            {
              width: 400,
              height: 400,
              crop: "fill",
              gravity: "face",
            },
          ]
        : uploadType === "cover"
          ? [
              {
                width: 1500,
                height: 500,
                crop: "fill",
              },
            ]
          : [
              {
                width: 1600,
                height: 1600,
                crop: "limit",
              },
            ];

    const buffer = Buffer.from(await file.arrayBuffer());

    const result = await new Promise<{ secure_url: string }>(
      (resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: `y/${user.id}/${uploadType}`,
            transformation,
            resource_type: "image",
          },
          (err, res) => {
            if (err) {
              console.error("Cloudinary Error:", err);
              return reject(err);
            }

            if (!res) {
              return reject(
                new Error("No response from Cloudinary"),
              );
            }

            resolve(res);
          },
        );

        stream.end(buffer);
      },
    );

    return NextResponse.json({
      url: result.secure_url,
    });
  } catch (error: unknown) {
    console.error("Upload API error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Internal Upload Server Error",
      },
      { status: 500 },
    );
  }
}