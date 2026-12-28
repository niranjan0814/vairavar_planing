import * as React from 'react';
import type { AuthUser } from './api';

let currentUser: AuthUser | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) {
    listener();
  }
}

export function setCachedAuthUser(user: AuthUser | null): void {
  currentUser = user;
  emit();
}

export function getCachedAuthUser(): AuthUser | null {
  return currentUser;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useCachedAuthUser(): AuthUser | null {
  return React.useSyncExternalStore(
    subscribe,
    getCachedAuthUser,
    () => null
  );
}
