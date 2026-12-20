import { z } from "zod";

export const localeSchema = z.enum(["pt-br", "en"]);
export const componentSchema = z.enum(["game", "launcher", "site"]);
export const statusSchema = z.enum(["new", "in_progress", "resolved", "closed"]);
const version = z
  .string()
  .trim()
  .regex(/^\d{1,6}(\.\d{1,6}){1,3}$/)
  .optional()
  .or(z.literal(""));
export const Mime = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "video/mp4": "mp4",
  "video/webm": "webm",
} as const;
export type MediaType = keyof typeof Mime;
export const limits = { image: 6_000_000, video: 25_000_000, total: 25_000_000, files: 3 };
export const contactNames = {
  email: "E-mail",
  discord: "Discord",
  telegram: "Telegram",
  whatsapp: "WhatsApp",
} as const;
const contactValue = z.string().trim().min(2).max(120);
const whatsappNumber = z
  .string()
  .trim()
  .max(40)
  .regex(/^\+[1-9][0-9 ().-]+$/)
  .transform((value) => value.replace(/[^+0-9]/g, ""))
  .refine((value) => /^\+[1-9]\d{7,14}$/.test(value));
const contact = z.discriminatedUnion("via", [
  z.object({ via: z.literal("email"), value: z.email().max(120) }).strict(),
  z
    .object({
      via: z.literal("discord"),
      value: contactValue.regex(/^@?[a-zA-Z0-9_.-]{2,32}(#\d{4})?$/),
    })
    .strict(),
  z
    .object({ via: z.literal("telegram"), value: contactValue.regex(/^@?[a-zA-Z0-9_]{5,32}$/) })
    .strict(),
  z.object({ via: z.literal("whatsapp"), value: whatsappNumber }).strict(),
]);
const attachment = z
  .object({
    type: z.enum(Object.keys(Mime) as [MediaType, ...MediaType[]]),
    size: z.number().int().min(1).max(limits.video),
  })
  .strict();
export const reportSchema = z
  .object({
    kind: z.enum(["bug", "suggestion"]),
    component: componentSchema,
    locale: localeSchema,
    title: z.string().trim().min(4).max(110),
    description: z.string().trim().min(10).max(4000),
    version,
    steps: z.string().trim().max(1600).default(""),
    expected: z.string().trim().max(650).default(""),
    contact: contact.optional(),
    consent: z.literal(true),
    website: z.literal("").optional(),
    files: z.array(attachment).max(limits.files).default([]),
  })
  .strict()
  .refine(
    (body) => {
      const videos = body.files.filter((file) => file.type.startsWith("video/"));
      const images = body.files.filter((file) => file.type.startsWith("image/"));
      return (
        videos.length <= 1 &&
        images.length <= 2 &&
        images.every((file) => file.size <= limits.image) &&
        body.files.reduce((sum, file) => sum + file.size, 0) <= limits.total
      );
    },
    { path: ["files"], message: "attachment_limits" },
  );

export const diagnosticSchema = z
  .object({
    eventId: z.uuid(),
    component: z.enum(["game", "launcher"]),
    locale: localeSchema,
    code: z.enum([
      "GAME_EXITED",
      "WINDOWS_START_ERROR",
      "GAME_START_ERROR",
      "GAME_RUNTIME_EXCEPTION",
      "LAUNCHER_OPERATION_ERROR",
      "LAUNCHER_STARTUP_ERROR",
      "LAUNCHER_UPDATE_ERROR",
    ]),
    nativeCode: z
      .string()
      .regex(/^0x[0-9A-Fa-f]{8}$/)
      .optional(),
    gameVersion: version,
    launcherVersion: version,
  })
  .strict();

export const sitePatchSchema = z
  .object({
    version: z.string().regex(/^\d{1,4}\.\d{1,4}\.\d{1,4}$/),
    pt: z.array(z.string().trim().min(3).max(240)).min(1).max(10),
    en: z.array(z.string().trim().min(3).max(240)).min(1).max(10),
  })
  .strict()
  .refine((patch) => patch.pt.length === patch.en.length, { path: ["en"] });
