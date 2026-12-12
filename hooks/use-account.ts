"use client";

import { useSyncExternalStore } from "react";
import { LAB_API } from "@/lib/lab-api";

export const ACCOUNT_STORAGE_KEY = "cultist_account";

/** The Discord account someone is logged in with. */
export interface Account {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  /** Their lab tests count without review. */
  trusted: boolean;
  /** They may review other people's lab tests. */
  canReview: boolean;
  /** They own the site and may read the feedback. */
  isOwner: boolean;
}

interface State {
  user: Account | null;
  /** The server has answered. Until then `user` is what we remembered. */
  checked: boolean;
}

// The login cookie is hidden from scripts, so the last answer is remembered
// here. It lets every page show the account at once, and means visitors who
// never logged in cost no request.
function readStored(): Account | null {
  try {
    const raw = JSON.parse(localStorage.getItem(ACCOUNT_STORAGE_KEY) ?? "null");
    if (typeof raw?.username !== "string") return null;
    return {
      username: raw.username,
      displayName: typeof raw.displayName === "string" ? raw.displayName : null,
      avatarUrl: typeof raw.avatarUrl === "string" ? raw.avatarUrl : null,
      trusted: raw.trusted === true,
      canReview: raw.canReview === true,
      isOwner: raw.isOwner === true,
    };
  } catch {
    return null;
  }
}

const SERVER_STATE: State = { user: null, checked: false };
let state: State | undefined;
let pending: Promise<void> | null = null;
const listeners = new Set<() => void>();

const getState = () => (state ??= { user: readStored(), checked: false });

function setState(next: State) {
  state = next;
  listeners.forEach((listener) => listener());
}

function setUser(user: Account | null) {
  try {
    if (user) localStorage.setItem(ACCOUNT_STORAGE_KEY, JSON.stringify(user));
    else localStorage.removeItem(ACCOUNT_STORAGE_KEY);
  } catch {
    // Private mode: the next page just has to ask again.
  }
  setState({ user, checked: true });
}

// Logging in or out in one tab updates the others.
function onStorage(event: StorageEvent) {
  if (event.key === ACCOUNT_STORAGE_KEY || event.key === null)
    setState({ user: readStored(), checked: getState().checked });
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** Asks the server who is logged in. Calls at the same time share a request. */
export function refreshAccount(): Promise<void> {
  pending ??= (async () => {
    try {
      const response = await fetch(`${LAB_API}/auth/me`, {
        credentials: "include",
        cache: "no-store",
      });
      const body = (await response.json()) as { data?: Account | null };
      if (!response.ok) throw new Error();
      setUser(body.data ?? null);
    } catch {
      // Being offline doesn't log anyone out.
      setState({ user: getState().user, checked: true });
    } finally {
      pending = null;
    }
  })();
  return pending;
}

/** Like refreshAccount, but at most once per page load. */
export async function checkAccount() {
  if (!getState().checked) await refreshAccount();
}

/** Confirms a remembered login. Makes no request for anyone else. */
export async function confirmRememberedAccount() {
  if (getState().user) await checkAccount();
}

/** False when the server could not be reached, and the login still stands. */
export async function logOut(): Promise<boolean> {
  try {
    const response = await fetch(`${LAB_API}/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
    if (!response.ok) return false;
    setUser(null);
    return true;
  } catch {
    return false;
  }
}

/** Starts a Discord login that comes back to this page. Browser only. */
export function loginUrl(path: string) {
  const back = new URL(path, window.location.origin);
  return `${LAB_API}/auth/discord/login?return=${encodeURIComponent(back.href)}`;
}

/** `ready` is false during server rendering and hydration. */
export function useAccount() {
  const current = useSyncExternalStore(subscribe, getState, () => SERVER_STATE);
  return { ...current, ready: current !== SERVER_STATE };
}
