export const SOCIAL_NETWORK_IDS = ["x", "linkedin"] as const;

export type SocialNetworkId = (typeof SOCIAL_NETWORK_IDS)[number];

export interface SocialNetwork {
  id: SocialNetworkId;
  name: string;
  handle: string | null;
  compose: "text" | "link";
}

export const SOCIAL_NETWORKS: Record<SocialNetworkId, SocialNetwork> = {
  x: { id: "x", name: "X", handle: "@dan2agi", compose: "text" },
  linkedin: { id: "linkedin", name: "LinkedIn", handle: null, compose: "link" },
};
