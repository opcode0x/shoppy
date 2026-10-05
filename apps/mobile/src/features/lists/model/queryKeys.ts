export const listKeys = {
  all: ["lists"] as const,
  invitations: ["invitations"] as const,
  sharing: (listId: string) => ["sharing", listId] as const,
  items: (listId: string, archived: boolean) => ["items", listId, archived] as const,
  allItems: (listId: string) => ["items", listId] as const,
};
