"use client";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient();
export const { useSession, signOut } = authClient;

export async function signUpWithUsername(input: { email: string; password: string; name: string; username: string }) {
  // `username` is a GameDeck additional field validated server-side.
  return authClient.signUp.email(input as Parameters<typeof authClient.signUp.email>[0]);
}
