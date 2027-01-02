import { z } from "zod";
import { GAME_MODES } from "./game-mode";
import { MAX_HIDEOUT_SKILL, TIMERS } from "./base-value-lab";

// A test someone ran from the Base Value Lab page. Shared by the feedback
// Worker (validation) and the page (building the request).

export const BASE_VALUE_SUBJECT_ID = /^[\w-]{1,120}$/;

const entrySchema = z
  .object({
    subjectId: z.string().regex(BASE_VALUE_SUBJECT_ID),
    qty: z.number().int().min(1).max(20),
  })
  .strict();

const fillerSchema = z
  .object({
    itemId: z
      .string()
      .regex(/^[a-f0-9]{24}$/i)
      .optional(),
    name: z.string().trim().min(1).max(200),
    baseValue: z.number().int().min(0).max(10_000_000),
    qty: z.number().int().min(1).max(20),
  })
  .strict();

const ITEM_ID = /^[a-f0-9]{24}$/i;
const value = z.number().int().min(0).max(10_000_000);
const partName = z.string().trim().min(1).max(200);
const partCount = z.number().int().min(1).max(20);

/** A gun the lab doesn't have yet, sent along with its first test. */
const newSubjectSchema = z
  .object({
    id: z.string().uuid(),
    mode: z.enum(["pvp", "pve"]),
    itemId: z.string().regex(ITEM_ID),
    // A custom build's name lists every part.
    name: z.string().trim().min(1).max(3_000),
    kind: z.enum(["weapon", "weapon-bare"]),
    durability: z.literal(100),
    owned: z.literal(1),
    apiBaseValue: value,
    frameValue: value.optional(),
    parts: z
      .array(z.object({ name: partName, count: partCount }).strict())
      .max(40)
      .optional(),
    build: z
      .object({
        gunValue: value,
        mods: z
          .array(
            z
              .object({
                itemId: z.string().regex(ITEM_ID),
                name: partName,
                baseValue: value,
                count: partCount,
              })
              .strict(),
          )
          .min(1)
          .max(40),
      })
      .strict()
      .optional(),
  })
  .strict();

export const baseValueTestSchema = z
  .object({
    testId: z.string().uuid(),
    mode: z.enum(["pvp", "pve"]),
    entries: z
      .array(entrySchema)
      .min(1)
      .max(5)
      .refine(
        (entries) =>
          new Set(entries.map((e) => e.subjectId)).size === entries.length,
        "Combine copies of the same item.",
      ),
    fillers: z.array(fillerSchema).max(10),
    /** Trusted testers only. Every one must be in `entries`. */
    newSubjects: z.array(newSubjectSchema).max(5).optional(),
    timer: z.enum(TIMERS),
    gameVersion: z
      .string()
      .trim()
      .regex(/^\d+(?:\.\d+){1,6}$/)
      .max(32)
      .optional(),
    prediction: z
      .object({
        nested: z.number().nonnegative().finite().nullable(),
        flat: z.number().nonnegative().finite().nullable(),
        api: z.number().nonnegative().finite().nullable(),
      })
      .strict()
      .optional(),
    hideoutSkill: z.number().int().min(0).max(MAX_HIDEOUT_SKILL).optional(),
    /** Only sent when a Sacred Amulet was used. */
    amuletLevel: z.number().int().min(1).max(MAX_HIDEOUT_SKILL).optional(),
    /** Game mode the tester played in, when they said. */
    playedMode: z.enum(GAME_MODES).optional(),
    /** Ignored. Sent by pages opened before Discord login existed. */
    contributor: z.string().trim().max(40).optional(),
    notes: z.string().trim().max(300).optional(),
    /** Ignored, like contributor. */
    clientId: z.string().uuid().optional(),
    /** Ignored too. Trusted testers had codes before Discord login. */
    testerCode: z.string().max(64).optional(),
  })
  .strict();

/** The short code that ties a Discord screenshot to a test. */
export const testReference = (testId: string) =>
  `LAB-${testId.slice(0, 8).toUpperCase()}`;

export type BaseValueTestSubmission = z.infer<typeof baseValueTestSchema>;
