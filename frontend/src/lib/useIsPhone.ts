import { useSyncExternalStore } from 'react';

// Narrower than Tailwind's `sm`, where the phone layout ends.
const phone = window.matchMedia('(max-width: 639.98px)');

const subscribe = (onChange: () => void) => {
  phone.addEventListener('change', onChange);
  return () => phone.removeEventListener('change', onChange);
};

export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => phone.matches);
}
