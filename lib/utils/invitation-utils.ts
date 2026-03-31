import { format, differenceInCalendarDays, isBefore } from "date-fns";

export interface InvitationExpirationStatus {
  isExpired: boolean;
  daysUntilExpiry: number;
  expiresString: string;
}

export function isInvitationExpired(
  expiresAt: string | Date | null | undefined,
): boolean {
  if (!expiresAt) return false;
  const expiryDate =
    expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  return isBefore(expiryDate, new Date());
}

export function getExpirationStatus(
  expiresAt: string | Date | null | undefined,
): InvitationExpirationStatus {
  if (!expiresAt) {
    return {
      isExpired: false,
      daysUntilExpiry: Number.POSITIVE_INFINITY,
      expiresString: "No expiration",
    };
  }

  const expiryDate =
    expiresAt instanceof Date ? expiresAt : new Date(expiresAt);
  const now = new Date();

  return {
    isExpired: isBefore(expiryDate, now),
    daysUntilExpiry: differenceInCalendarDays(expiryDate, now),
    expiresString: format(expiryDate, "MMM d, yyyy"),
  };
}
