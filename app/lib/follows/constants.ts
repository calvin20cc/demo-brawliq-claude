// Shared by the follow Server Actions, the follow queries and the client FollowButton, so it must
// stay free of `server-only` / db imports.

export const FOLLOW_TARGET_TYPES = ["fighter", "fight", "event"] as const;
export type FollowTargetKind = (typeof FOLLOW_TARGET_TYPES)[number];

// Max follows per user (Story 5.3 deferred item: `follows.target_id` is uncapped by the schema).
export const MAX_FOLLOWS_PER_USER = 500;

// The follows → users foreign key (migration 0011). A violation means the account row is gone
// (deleted/banned user with a still-valid JWT).
export const FOLLOWS_USER_FK = "follows_user_id_users_id_fk";

// Only UFC exists today. Used as the "browse fighters" CTA target on the empty /home state; replace
// with a league picker when a second league ships (Vision epic V2).
export const DEFAULT_LEAGUE_SLUG = "ufc";
