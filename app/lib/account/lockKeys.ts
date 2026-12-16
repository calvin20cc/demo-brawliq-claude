// Advisory-lock keys shared by the account features (pure — no server-only imports).
//
// The data-export claim (Story 5.8) and the account deletion (Story 5.9) must serialise on the SAME
// per-user lock; keeping the key in one helper means the two can never drift apart.
export const exportLockKey = (userId: string): string => `data_export:${userId}`;
