export interface OrganizerFollowParams {
  businessId: string;
}

export interface OrganizerFollowResult extends OrganizerFollowParams {
  isFollowing: boolean;
}
