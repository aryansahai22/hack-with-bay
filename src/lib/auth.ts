import { cookies } from "next/headers";
import type { Profile } from "@/lib/types";
import { ensureProfile, getProfile } from "@/lib/store";

const COOKIE_NAME = "aven_user_id";

export async function currentUser(): Promise<Profile | null> {
  const cookieStore = await cookies();
  const userId = cookieStore.get(COOKIE_NAME)?.value;
  if (!userId) return null;
  return getProfile(userId);
}

export async function requireUser(): Promise<Profile> {
  const user = await currentUser();
  if (!user) {
    throw new Error("Authentication required");
  }
  return user;
}

export async function login(email: string, displayName?: string): Promise<Profile> {
  const profile = await ensureProfile(email, displayName);
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, profile.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return profile;
}

export async function logout(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
