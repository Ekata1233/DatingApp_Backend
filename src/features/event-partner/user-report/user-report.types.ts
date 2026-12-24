export type Reporter = {
  id: string;
  businessId: string;
  role: "ORGANIZER" | "HOST";
  hostId?: string;
};
