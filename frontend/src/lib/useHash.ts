import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('hashchange', onChange);
  window.addEventListener('popstate', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
    window.removeEventListener('popstate', onChange);
  };
}

/** The part of the address after "#", without the "#". */
export function useHash(): string {
  return useSyncExternalStore(subscribe, () => window.location.hash.slice(1));
}

/** Change the address without adding a step to the browser's Back button. */
export function replaceHash(hash: string): void {
  window.history.replaceState(null, '', `#${hash}`);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

export function clearHash(): void {
  window.history.pushState(null, '', window.location.pathname + window.location.search);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}
