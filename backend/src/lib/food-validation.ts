import { z } from "zod";

export const foodCategories = ["PRODUCE", "DAIRY", "BAKERY", "PREPARED_MEALS", "MEAT", "SEAFOOD", "PANTRY", "OTHER"] as const;
export const quantityUnits = ["SERVINGS", "KILOGRAMS", "GRAMS", "LITERS", "ITEMS", "BOXES"] as const;
export const dietClassifications = ["VEGETARIAN", "NON_VEGETARIAN"] as const;

const decimalQuantity = z.number().finite().positive().max(999_999_999).refine((value) => Math.round(value * 1000) / 1000 === value, "Quantity may have at most three decimal places.");
const coordinate = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
}).strict();
const timestamp = z.string().datetime({ offset: true }).transform((value) => new Date(value)).pipe(z.date());

const donationFieldsSchema = z.object({
  title: z.string().trim().min(3).max(180),
  description: z.string().trim().max(5000).nullable().optional(),
  category: z.enum(foodCategories),
  dietClassification: z.enum(dietClassifications),
  quantity: decimalQuantity,
  unit: z.enum(quantityUnits),
  photoUrls: z.array(z.url({ protocol: /^https?$/ }).max(2048).or(z.string().regex(/^\/api\/photos\/[a-f0-9-]{36}\.webp$/))).min(1).max(8),
  preparedAt: timestamp,
  consumptionDeadline: timestamp,
  storageDetails: z.string().trim().min(3).max(1000),
  allergens: z.array(z.string().trim().min(1).max(80)).max(50).refine((items) => new Set(items.map((item) => item.toLowerCase())).size === items.length, "Allergen entries must be unique."),
  safetyDeclarationAccepted: z.literal(true),
  allergenDeclarationAccepted: z.literal(true),
  pickupAddress: z.string().trim().min(5).max(500),
  pickupLocation: coordinate,
}).strict();

export const donationInputSchema = donationFieldsSchema.superRefine((value, context) => {
  const now = Date.now();
  if (value.preparedAt.getTime() > now) context.addIssue({ code: "custom", path: ["preparedAt"], message: "Preparation time cannot be in the future." });
  if (value.consumptionDeadline.getTime() <= now) context.addIssue({ code: "custom", path: ["consumptionDeadline"], message: "Consumption deadline must be in the future." });
  if (value.consumptionDeadline <= value.preparedAt) context.addIssue({ code: "custom", path: ["consumptionDeadline"], message: "Consumption deadline must follow preparation time." });
});

export const donationPatchSchema = donationFieldsSchema.partial().strict().superRefine((value, context) => {
  if (Object.keys(value).length === 0) context.addIssue({ code: "custom", message: "Provide at least one field to update." });
  const now = Date.now();
  if (value.preparedAt && value.preparedAt.getTime() > now) context.addIssue({ code: "custom", path: ["preparedAt"], message: "Preparation time cannot be in the future." });
  if (value.consumptionDeadline && value.consumptionDeadline.getTime() <= now) context.addIssue({ code: "custom", path: ["consumptionDeadline"], message: "Consumption deadline must be in the future." });
});

const requirementFieldsSchema = z.object({
  title: z.string().trim().min(3).max(180),
  category: z.enum(foodCategories),
  quantity: decimalQuantity,
  unit: z.enum(quantityUnits),
  neededBy: timestamp.nullable().optional(),
  location: coordinate,
}).strict();

export const requirementInputSchema = requirementFieldsSchema.superRefine((value, context) => {
  if (value.neededBy && value.neededBy.getTime() <= Date.now()) context.addIssue({ code: "custom", path: ["neededBy"], message: "Required-by deadline must be in the future." });
});

export const requirementPatchSchema = requirementFieldsSchema.partial().strict().superRefine((value, context) => {
  if (Object.keys(value).length === 0) context.addIssue({ code: "custom", message: "Provide at least one field to update." });
  if (value.neededBy && value.neededBy.getTime() <= Date.now()) context.addIssue({ code: "custom", path: ["neededBy"], message: "Required-by deadline must be in the future." });
});

export const claimInputSchema = z.object({
  donationId: z.string().uuid().toLowerCase(),
  requirementId: z.string().uuid().toLowerCase(),
  quantity: decimalQuantity,
}).strict();


export function validateDonationDates(input: { preparedAt: Date | null; expiresAt: Date }, now = new Date()): string | null {
  if (!input.preparedAt) return "Preparation time is required.";
  if (input.preparedAt > now) return "Preparation time cannot be in the future.";
  if (input.expiresAt <= now) return "Consumption deadline has passed.";
  if (input.expiresAt <= input.preparedAt) return "Consumption deadline must follow preparation time.";
  return null;
}
