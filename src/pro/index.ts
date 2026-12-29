// Pro-only frontend features. Imported only when import.meta.env.VITE_PRO === 'true'.
export const isPro = import.meta.env.VITE_PRO === 'true';

export function edition(): 'core' | 'pro' {
  return isPro ? 'pro' : 'core';
}
