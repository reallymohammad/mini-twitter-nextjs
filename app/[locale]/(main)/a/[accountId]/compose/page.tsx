"use client";

import { useState, useRef } from "react";
import { useTranslations } from "next-intl";
import { useRouter, useParams } from "next/navigation";
import TextareaAutosize from "react-textarea-autosize";
import Image from "next/image";
import { toast } from "sonner";
import { useCurrentUser } from "@/lib/hooks/useCurrentUser";
import { ImageIcon, X, Loader2 } from "lucide-react";

const MAX_LENGTH = 280;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

export default function ComposePage() {
  const router = useRouter();
  const t = useTranslations("compose");
  const currentUser = useCurrentUser();

  const { locale, accountId } = useParams<{
    locale: string;
    accountId: string;
  }>();

  const [content, setContent] = useState("");
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreview, setMediaPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
const [isNavigating, setIsNavigating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const remaining = MAX_LENGTH - content.length;

  const canSubmit =
    (content.trim().length > 0 || !!mediaFile) &&
    remaining >= 0 &&
    !isSubmitting &&
    !!accountId;

  const handleMediaChange = (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (file.size > MAX_FILE_SIZE) {
      toast.error(t("error.fileSize"));
      e.target.value = "";
      return;
    }

    if (!file.type.startsWith("image/")) {
      toast.error(t("error.fileType"));
      e.target.value = "";
      return;
    }

    if (mediaPreview) {
      URL.revokeObjectURL(mediaPreview);
    }

    setMediaFile(file);
    setMediaPreview(URL.createObjectURL(file));
  };

  const handleRemoveMedia = () => {
    if (mediaPreview) {
      URL.revokeObjectURL(mediaPreview);
    }

    setMediaFile(null);
    setMediaPreview(null);

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async () => {
    if (!currentUser) {
      toast.error(t("error.notLoggedIn"));
      return;
    }

    if (!accountId || !canSubmit) return;

    setIsSubmitting(true);

    try {
      let mediaUrls: string[] = [];

      if (mediaFile) {
        const formData = new FormData();

        formData.append("file", mediaFile);
        formData.append("type", "post");
        formData.append("accountId", accountId);

        const uploadRes = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });

        const uploadData = await uploadRes.json();

        if (!uploadRes.ok) {
          throw new Error(
            uploadData.error || t("error.uploadFailed"),
          );
        }

        mediaUrls = [uploadData.url];
      }

      const res = await fetch("/api/posts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          accountId,
          expectedUserId: currentUser.id,
          content: content.trim(),
          mediaUrls,
        }),
      });

      const data = await res.json();

      if (res.status === 409) {
        router.refresh();

        throw new Error(
          data.error || "Session changed. Please try again.",
        );
      }

      if (!res.ok) {
        throw new Error(
          data.error || t("error.postFailed"),
        );
      }

         toast.success(t("success"));

      setContent("");
      handleRemoveMedia();
setIsNavigating(true);
      router.push(
        `/${locale}/a/${accountId}/status/${data.id}`,
      );

      return;
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : t("error.unexpected"),
      );
        } finally {
      // Keep the submit state active after successful navigation.
      if (!isNavigating) {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="mx-auto max-w-xl p-4">
      <div className="flex gap-3">
        <div className="relative h-12 w-12 shrink-0">
          {currentUser?.avatarUrl ? (
            <Image
              src={currentUser.avatarUrl}
              alt={currentUser.username}
              width={48}
              height={48}
              className="h-12 w-12 rounded-full object-cover"
              onError={(e) => {
                const target = e.currentTarget;
                target.style.display = "none";

                const fallback =
                  target.nextElementSibling as HTMLElement;

                if (fallback) {
                  fallback.style.display = "flex";
                }
              }}
            />
          ) : null}

          <div
            className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-200 text-xl font-semibold text-gray-600 dark:bg-gray-700 dark:text-gray-300"
            style={{
              display: currentUser?.avatarUrl ? "none" : "flex",
            }}
          >
            {currentUser?.fullName?.[0]?.toUpperCase() || "؟"}
          </div>
        </div>

        <div className="min-w-0 flex-1">
          <TextareaAutosize
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={t("placeholder")}
            className="min-h-[80px] w-full resize-none bg-transparent text-lg outline-none placeholder:text-gray-400"
            disabled={isSubmitting}
            autoFocus
            dir="auto"
          />

          {mediaPreview && (
            <div className="relative mt-3 overflow-hidden rounded-2xl border border-gray-200">
              <Image
                src={mediaPreview}
                alt="preview"
                width={500}
                height={300}
                unoptimized
                className="max-h-80 w-full object-cover"
              />

              <button
                type="button"
                onClick={handleRemoveMedia}
                disabled={isSubmitting}
                className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
              >
                <X size={16} />
              </button>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between border-t border-gray-100 pt-3">
            <div className="flex items-center gap-3">
              <input
                type="file"
                accept="image/*"
                ref={fileInputRef}
                onChange={handleMediaChange}
                className="hidden"
                id="media-upload-input"
                disabled={isSubmitting || !!mediaFile}
              />

              <label
                htmlFor="media-upload-input"
                className={`cursor-pointer text-blue-500 hover:text-blue-600 ${
                  isSubmitting || mediaFile
                    ? "pointer-events-none opacity-50"
                    : ""
                }`}
              >
                <ImageIcon size={20} />
              </label>
            </div>

            <div className="flex items-center gap-3">
              <span
                className={`text-sm ${
                  remaining < 0
                    ? "text-red-500"
                    : remaining <= 20
                      ? "text-yellow-500"
                      : "text-gray-400"
                }`}
              >
                {remaining}
              </span>

              <button
                type="button"
                onClick={handleSubmit}
                disabled={!canSubmit}
                className="flex items-center gap-2 rounded-full bg-blue-500 px-5 py-1.5 font-semibold text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isSubmitting && (
                  <Loader2 size={16} className="animate-spin" />
                )}

                {t("submit")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}