import { z } from 'zod'
import type { Action, Commands } from './types'

const label = (length: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(length)
    .regex(/^[^\p{Cc}]*$/u)
const id = z.uuid()
const householdId = id
const currency = z.string().regex(/^[A-Z]{3}$/)
const nonNegative = (max: number) => z.number().int().min(0).max(max)
const money = z
  .number()
  .min(0.01)
  .max(10000000)
  .refine((n) => Number(n.toFixed(2)) === n)
const beds = nonNegative(30)
const baths = z.number().min(0).max(30).multipleOf(0.5)
const commute = nonNegative(1440)
const url = z
  .string()
  .trim()
  .max(2048)
  .regex(/^https?:\/\/[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*(?::\d{1,5})?(?:[/?#][^\s\\\p{Cc}]*)?$/iu)
  .refine((value) => {
    try {
      const parsed = new URL(value)
      return !parsed.username && !parsed.password && !!parsed.hostname
    } catch {
      return false
    }
  })
const displayName = label(40)
export const pointSchema = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
})
export const listingSchema = z
  .strictObject({
    title: label(100),
    area: label(100),
    point: pointSchema.optional(),
    url,
    rent: money,
    currency,
    beds: beds.nullable(),
    baths: baths.nullable(),
    furnished: z.boolean().nullable(),
    commute: commute.nullable(),
    rooms: z.array(money).max(30),
  })
  .refine((l) => l.rooms.reduce((sum, c) => sum + Math.round(c * 100), 0) <= Math.round(l.rent * 100))
export const preferencesSchema = z.strictObject({
  cap: money,
  furnished: z.boolean(),
  minBeds: beds,
  minBaths: baths,
  maxCommute: commute.nullable(),
  optIn: z.boolean(),
})
const schemas = {
  session: z.strictObject({}),
  board: z.strictObject({ householdId }),
  create: z.strictObject({ name: label(80), location: label(80), currency, displayName }),
  join: z.strictObject({ token: z.string().regex(/^[a-f0-9]{64}$/), displayName }),
  invite: z.strictObject({ householdId }),
  revoke: z.strictObject({ householdId, inviteId: id }),
  add: z.strictObject({ householdId, listing: listingSchema }),
  favorite: z.strictObject({ householdId, listingId: id, favorite: z.boolean() }),
  comment: z.strictObject({
    householdId,
    listingId: id,
    body: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .regex(/^[^\x00-\x08\x0b-\x1f\x7f]*$/),
  }),
  preferences: z.strictObject({ householdId, preferences: preferencesSchema }),
  clearPreferences: z.strictObject({ householdId }),
} satisfies { [A in Action]: z.ZodType<Commands[A]> }
export type Command = { [A in Action]: { action: A; payload: Commands[A] } }[Action]
export function parseCommand(action: unknown, payload: unknown): Command | null {
  if (typeof action !== 'string' || !Object.hasOwn(schemas, action)) return null
  const result = schemas[action as Action].safeParse(payload)
  return result.success ? ({ action, payload: result.data } as Command) : null
}
