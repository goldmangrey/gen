export const USER_IDS = ["user1", "user2", "user3"] as const;
export type UserId = (typeof USER_IDS)[number];

export type SyncInPayloadItem = {
  documentId: string;
  userId: UserId;
  progress: number;
  isAcknowledged: boolean;
  ackDate: string | null;
};

