/**
 * Team invitation-related queries and mutations
 * Handles team invitation management and acceptance/rejection
 */

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { queryKeys } from "@/lib/query-keys";
import { useIdempotencyToken } from "./use-idempotency-token";

type HttpError = Error & { status?: number };

export interface TeamInvitation {
  id: string;
  token: string | null;
  teamId: string;
  userId?: string;
  email: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  invitedAt: string;
  joinedAt?: string;
  expiresAt?: string | null;
  team: {
    id: string;
    name: string;
    description?: string;
    project?: string;
    owner: {
      name?: string;
      email: string;
    };
    organization?: {
      id: string;
      name: string;
    };
  };
}

/**
 * Fetch pending team invitations for current user
 */
export const useTeamInvitations = () => {
  return useQuery({
    queryKey: queryKeys.teams.invitations(),
    queryFn: async () => {
      const response = await fetch("/api/teams/invitations", {
        cache: "no-store",
      });
      if (!response.ok) {
        // Handle 401 (Unauthorized) - redirect to login
        if (response.status === 401) {
          window.location.href = "/api/auth/signin";
          const error = new Error("Unauthorized") as HttpError;
          error.status = 401;
          throw error;
        }
        const error = new Error(
          "Failed to fetch team invitations",
        ) as HttpError;
        error.status = response.status;
        throw error;
      }
      const payload = await response.json();
      const invitations = (payload.data || payload) as TeamInvitation[];

      // API already returns only PENDING rows, but locally hide any records
      // that are past expiresAt while awaiting scheduled EXPIRED cleanup.
      return invitations.filter((invitation) => {
        if (!invitation.expiresAt) return true;
        return new Date(invitation.expiresAt) > new Date();
      });
    },
    retry: (failureCount, error) => {
      const status = (error as HttpError)?.status;
      if (status === 401 || status === 403 || status === 404) return false;
      return failureCount < 2;
    },
    staleTime: 2 * 60 * 1000, // 2 minutes
  });
};

/**
 * Accept a team invitation
 */
export const useAcceptInvitation = () => {
  const queryClient = useQueryClient();
  const { token: idempotencyToken, reset: resetIdempotencyToken } =
    useIdempotencyToken();

  return useMutation({
    mutationFn: async ({
      invitationId,
      invitationToken,
    }: {
      invitationId: string;
      invitationToken: string;
    }) => {
      const response = await fetch(
        `/api/invitations/${invitationToken}/accept`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyToken,
          },
        },
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to accept invitation");
      }

      return { ...(await response.json()), invitationId };
    },
    onSuccess: () => {
      resetIdempotencyToken();
      // Invalidate related queries
      queryClient.invalidateQueries({
        queryKey: queryKeys.teams.invitations(),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.teams.member() });
      queryClient.invalidateQueries({
        queryKey: queryKeys.user.sidebarStats(),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
    },
  });
};

/**
 * Reject a team invitation
 */
export const useRejectInvitation = () => {
  const queryClient = useQueryClient();
  const { token: idempotencyToken, reset: resetIdempotencyToken } =
    useIdempotencyToken();

  return useMutation({
    mutationFn: async ({
      invitationId,
      invitationToken,
    }: {
      invitationId: string;
      invitationToken: string;
    }) => {
      const response = await fetch(
        `/api/invitations/${invitationToken}/reject`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyToken,
          },
        },
      );

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Failed to reject invitation");
      }

      return { ...(await response.json()), invitationId };
    },
    onMutate: async ({ invitationId }) => {
      // Cancel in-flight fetches to prevent them overwriting the optimistic update
      await queryClient.cancelQueries({
        queryKey: queryKeys.teams.invitations(),
      });

      // Snapshot previous data for rollback on error
      const previousInvitations = queryClient.getQueryData<TeamInvitation[]>(
        queryKeys.teams.invitations(),
      );

      // Optimistically remove the declined invitation from cache immediately
      queryClient.setQueryData<TeamInvitation[]>(
        queryKeys.teams.invitations(),
        (prev) => prev?.filter((inv) => inv.id !== invitationId) ?? [],
      );

      return { previousInvitations };
    },
    onError: (_error, _payload, context) => {
      // Rollback optimistic update if the mutation fails
      if (context?.previousInvitations !== undefined) {
        queryClient.setQueryData(
          queryKeys.teams.invitations(),
          context.previousInvitations,
        );
      }
    },
    onSuccess: () => {
      resetIdempotencyToken();
      // Force refetch to guarantee fresh server data after successful decline
      queryClient.refetchQueries({ queryKey: queryKeys.teams.invitations() });
      queryClient.invalidateQueries({
        queryKey: queryKeys.user.sidebarStats(),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all() });
    },
  });
};
