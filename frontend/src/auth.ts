import { HandHeart, Truck, Utensils } from "lucide-react";

export const roles = [
  { id: "DONOR", label: "Donor", icon: Utensils, description: "Share surplus food from your kitchen, event or business." },
  { id: "NGO", label: "NGO", icon: HandHeart, description: "Find food for the people your organization serves." },
  { id: "DELIVERY_PARTNER", label: "Delivery Partner", icon: Truck, description: "Collect food and deliver it to local organizations." },
] as const;
export type PublicRole = typeof roles[number]["id"];
export type Role = PublicRole | "ADMIN";
export type User = {
  id: string; displayName: string; role: Role; email: string; phone: string | null; avatarUrl: string | null;
  organization: { name: string; status: string } | null;
};
export type Session = { user: User; expiresIn: number };
export const home = (role: Role) => "/dashboard/" + role.toLowerCase().replace("_", "-");
export const label = (role: Role) => roles.find(r => r.id === role)?.label ?? "Admin";

export class AuthError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function auth<T>(path: string, body?: object, account?: string): Promise<T> {
  const response = await fetch("/api/auth/" + path, {
    method: path === "session" ? "GET" : path === "profile" ? (body ? "PATCH" : "GET") : "POST",
    headers: { "X-AaharSetu":"web", ...(account && {"X-Account":account}), ...(body && { "Content-Type": "application/json" }) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000), cache: "no-store",
  });
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new AuthError(response.status === 429 ? "Too many attempts. Try again in 15 minutes." :
    data?.error || "The service is unavailable. Try again.", response.status);
  if (!data && path !== "logout" && path !== "session") throw new Error("Missing response");
  return data;
}
export function message(error: unknown) {
  return error instanceof AuthError ? error.message : "Could not reach AaharSetu. Check your connection and try again.";
}
