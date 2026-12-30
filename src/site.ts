export const SOCIAL: { id: 'github' | 'discord' | 'telegram' | 'x'; name: string; url: string }[] =
  [
    { id: 'github', name: 'GitHub', url: 'https://github.com/quotetyping/quotetyping' },
    { id: 'discord', name: 'Discord', url: '' },
    { id: 'telegram', name: 'Telegram', url: 'https://t.me/quotetyping' },
    { id: 'x', name: 'X', url: 'https://x.com/quotetyping' },
  ];

export interface Wallet {
  coin: string;
  network: string;
  address: string;
}

export const EMAIL: string = 'contact@quotetyping.com';

export const WALLETS: Wallet[] = [];
