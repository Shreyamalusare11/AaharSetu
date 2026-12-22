import { createContext, useContext, useState } from "react";

export type Listing = {
  id: string;
  title: string;
  category: string;
  unit: string;
  quantity: string;
  remaining: string;
  status: string;
};
export type Food = Listing & {
  photoUrls: string[];
  preparedAt: string;
  consumptionDeadline: string;
  storageDetails: string;
  allergens: string[];
  dietClassification: string;
  pickupAddress: string;
  description: string;
  safetyHold: boolean;
  rejected: boolean;
};
export type Need = Listing & { neededBy: string | null; location?: { latitude: number; longitude: number } };
export type Match = Food & { distanceKm: number; maxClaimable: string };
export type Notice = { id: string; title: string; body: string; type?: string; createdAt: string; status: string };
export type Allocation = {
  id: string;
  userId: string;
  user: { displayName: string; organization?: { name: string } | null };
  status: string;
  quantity: string;
  createdAt: string;
  donation: Pick<
    Food,
    "title" | "unit" | "storageDetails" | "allergens" | "pickupAddress" | "safetyHold" | "rejected" | "photoUrls"
  > & { id:string; donorId: string; donor: { displayName: string; organization?: { name: string } | null }; expiresAt: string };
  deliveries: {
    id:string; createdAt: string; inspections:{notes:string; outcome:string; inspectedAt:string}[];
    status: string;
    selfPickup: boolean;
    inspected: boolean;
    partnerId: string | null;
    partner?: { displayName: string };
    pickedUpAt: string | null;
    deliveredAt: string | null;
    reviews: { authorId: string; subjectUserId: string; rating: number }[];
  }[];
  distributions: { status: string; distributedAt: string }[];
};
export const categories = [
  "PREPARED_MEALS",
  "PRODUCE",
  "DAIRY",
  "BAKERY",
  "MEAT",
  "SEAFOOD",
  "PANTRY",
  "OTHER",
];
export const units = ["SERVINGS", "KILOGRAMS", "GRAMS", "LITERS", "ITEMS", "BOXES"];
export const words = (value: string) =>
  value
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/^./, (c) => c.toUpperCase());
export const date = (value: string) =>
  new Date(value).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
export const local = (value: string) => {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
export const done = (a: Allocation) => a.distributions.find((d) => d.status === "COMPLETED");
export function api(account: string) {
  return async function request<T>(path: string, method = "GET", body?: object, key?: string): Promise<T> {
    const upload = body instanceof File;
    const res = await fetch("/api/" + path, {
      method,
      signal: AbortSignal.timeout(20000),
      cache: "no-store",
      headers: {
        "X-AaharSetu":"web", "X-Account":account,
        ...(key && { "Idempotency-Key": key }),
        ...(body && { "Content-Type": upload ? body.type : "application/json" }),
      },
      body: upload ? body : JSON.stringify(body),
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (res.status === 401) document.dispatchEvent(new Event("session-invalid"));
    if (!res.ok)
      throw new Error(
        (data?.fields?.[0]?.message || data?.error || "Request failed. Try again.") +
          (res.status === 409 ? " Availability and status are being refreshed." : ""),
      );
    return data;
  };
}
export const Context = createContext<{
  request: ReturnType<typeof api>;
  refresh: () => void;
  go: (tab: string) => void;
  donor: boolean;
} | null>(null);
export function useAction() {
  const ctx = useContext(Context)!;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(fn: () => Promise<void>): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError("");
    try {
      await fn();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to complete request.");
      return false;
    } finally {
      setBusy(false);
      ctx.refresh();
    }
  }
  return { ...ctx, run, busy, error };
}
