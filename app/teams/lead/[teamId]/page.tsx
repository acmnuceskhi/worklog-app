"use client";

import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/states/error-state";
import { LoadingState } from "@/components/states/loading-state";
import { ErrorBoundary } from "@/components/error-boundary";
import { PageHeader } from "@/components/ui/page-header";
import { toast } from "sonner";
import { Plus, ClipboardList, BarChart3, AlertTriangle } from "lucide-react";
import { useSharedSession } from "@/components/providers";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import {
  useTeam,
  useTeamWorklogs,
  useRemoveTeamMember,
  useDeleteWorklog,
  useCreateWorklog,
  useUpdateWorklogStatus,
} from "@/lib/hooks";
import {
  formatLocalDate,
  getDeadlineStatus,
  parseDeadline,
} from "@/lib/deadline-utils";
import type { ProgressStatus } from "@/lib/hooks/use-worklogs";
import { Pagination } from "@/components/ui/pagination";

import dynamic from "next/dynamic";

const TeamStatsCards = dynamic(
  () => import("@/components/teams/lead").then((mod) => mod.TeamStatsCards),
  {
    loading: () => <Skeleton className="h-48 w-full rounded-xl" />,
  },
);

const AssignTaskModal = dynamic(
  () => import("@/components/teams/lead").then((mod) => mod.AssignTaskModal),
  {
    ssr: false,
    loading: () => <Skeleton className="h-64 w-full rounded-xl" />,
  },
);

const TeamWorklogTable = dynamic(
  () => import("@/components/teams/lead").then((mod) => mod.TeamWorklogTable),
  {
    loading: () => <Skeleton className="h-64 w-full rounded-xl" />,
  },
);

const TeamMembersPanel = dynamic(
  () => import("@/components/teams/lead").then((mod) => mod.TeamMembersPanel),
  {
    loading: () => <Skeleton className="h-48 w-full rounded-xl" />,
  },
);

import {
  type WorklogRow,
  type MemberRow,
  type MemberOption,
  type AssignTaskFormState,
} from "@/components/teams/lead";

// ── Helpers ──────────────────────────────────────────────────────────────────

const PROGRESS_MAP: Record<ProgressStatus, number> = {
  STARTED: 25,
  HALF_DONE: 50,
  COMPLETED: 75,
  REVIEWED: 90,
  GRADED: 100,
};

const STATUS_LABELS: Record<ProgressStatus, string> = {
  STARTED: "Started",
  HALF_DONE: "Halfway done",
  COMPLETED: "Completed",
  REVIEWED: "Reviewed",
  GRADED: "Graded",
};

// ── Types ────────────────────────────────────────────────────────────────────

interface TeamData {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  organizationWasDeleted?: boolean;
  owner: {
    id: string;
    name: string | null;
    email: string | null;
    image?: string | null;
  };
  organization?: {
    id: string;
    name: string;
  };
  members: Array<{
    id: string;
    userId?: string;
    email: string;
    status: "ACCEPTED";
    user?: {
      id: string;
      name: string | null;
      email: string | null;
      image?: string | null;
    };
  }>;
  _count?: {
    worklogs: number;
  };
}

// ── Page entry point ─────────────────────────────────────────────────────────

export default function TeamDetailsPage({
  params,
}: {
  params: Promise<{ teamId: string }>;
}) {
  return (
    <ErrorBoundary>
      <TeamDetailsContent params={params} />
    </ErrorBoundary>
  );
}

// ── Main content ─────────────────────────────────────────────────────────────

function TeamDetailsContent({
  params,
}: {
  params: Promise<{ teamId: string }>;
}) {
  const { teamId } = use(params);

  /* ── Data fetching ───────────────────────────────────────────────────── */ const [
    worklogPage,
    setWorklogPage,
  ] = useState(1);
  const { data: session } = useSharedSession();
  const { data: team, isLoading, error, refetch } = useTeam(teamId);
  const { data: paginatedWorklogs, isLoading: worklogsLoading } =
    useTeamWorklogs(teamId, worklogPage, 25);
  const worklogs = useMemo(
    () => paginatedWorklogs?.items ?? [],
    [paginatedWorklogs?.items],
  );

  /* ── Mutations ───────────────────────────────────────────────────────── */
  const removeMemberMutation = useRemoveTeamMember(teamId);
  const deleteWorklogMutation = useDeleteWorklog(teamId);
  const createWorklogMutation = useCreateWorklog();
  const updateStatusMutation = useUpdateWorklogStatus();

  /* ── UI state ────────────────────────────────────────────────────────── */
  const [showAssign, setShowAssign] = useState(false);
  const notifiedRef = useRef<Set<string>>(new Set());
  const [memberToRemove, setMemberToRemove] = useState<{
    memberId: string;
    memberName: string;
  } | null>(null);
  const [worklogToDelete, setWorklogToDelete] = useState<{
    id: string;
    title: string;
  } | null>(null);

  /* ── Derived: worklog rows ───────────────────────────────────────────── */
  const worklogRows = useMemo<WorklogRow[]>(
    () =>
      worklogs.map((w) => ({
        id: w.id,
        userId: w.user?.id ?? "",
        title: w.title,
        description: w.description ?? "",
        githubLink: w.githubLink || undefined,
        memberName: w.user?.name || w.user?.email || "Unknown",
        status: w.progressStatus as ProgressStatus,
        statusLabel:
          STATUS_LABELS[w.progressStatus as ProgressStatus] ?? w.progressStatus,
        progress: PROGRESS_MAP[w.progressStatus as ProgressStatus] ?? 0,
        deadline: w.deadline ?? null,
        createdAt: w.createdAt,
        updatedAt: w.updatedAt,
      })),
    [worklogs],
  );

  /* ── Derived: stats ──────────────────────────────────────────────────── */
  const stats = useMemo(() => {
    const total = worklogRows.length;
    const completed = worklogRows.filter((r) =>
      ["COMPLETED", "REVIEWED", "GRADED"].includes(r.status),
    ).length;
    const reviewPending = worklogRows.filter(
      (r) => r.status === "COMPLETED",
    ).length;
    const avg =
      total > 0
        ? Math.round(worklogRows.reduce((s, r) => s + r.progress, 0) / total)
        : 0;

    const now = new Date();

    let overdue = 0;
    let dueSoon = 0;
    for (const r of worklogRows) {
      if (
        !r.deadline ||
        ["COMPLETED", "REVIEWED", "GRADED"].includes(r.status)
      ) {
        continue;
      }
      const d = parseDeadline(r.deadline);
      if (!d) continue;
      // Use end-of-day for deadline comparison to match getDeadlineStatus logic
      const dEnd = new Date(d);
      dEnd.setHours(23, 59, 59, 999);
      if (now > dEnd) {
        overdue++;
      } else {
        const diffDays = Math.ceil(
          (dEnd.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
        );
        if (diffDays <= 3) dueSoon++;
      }
    }

    return { avg, completed, total, overdue, dueSoon, reviewPending };
  }, [worklogRows]);

  /* ── Derived: member rows ────────────────────────────────────────────── */
  const memberRows = useMemo<MemberRow[]>(() => {
    if (!team) return [];
    const teamData = team as TeamData;

    const ownerWorklogs = worklogs.filter((w) => w.userId === teamData.ownerId);
    const ownerRated = ownerWorklogs.filter(
      (w) => w.ratings && w.ratings.length > 0,
    );
    const ownerAvg =
      ownerRated.length > 0
        ? Number(
            (
              ownerRated.reduce((sum, w) => {
                const wAvg =
                  w.ratings!.reduce((s, r) => s + r.value, 0) /
                  w.ratings!.length;
                return sum + wAvg;
              }, 0) / ownerRated.length
            ).toFixed(1),
          )
        : 0;

    const ownerRow: MemberRow = {
      id: `owner-${teamData.ownerId}`,
      name: teamData.owner?.name || teamData.owner?.email || "Team Owner",
      email: teamData.owner?.email || "",
      contribution: `${ownerWorklogs.length} Worklogs`,
      rating: ownerAvg,
      taskCount: ownerWorklogs.length,
      canRemove: false,
    };

    const acceptedMemberRows = teamData.members.map((m) => {
      const userId = m.user?.id;
      const memberWorklogs = userId
        ? worklogs.filter((w) => w.userId === userId)
        : [];
      const ratedWorklogs = memberWorklogs.filter(
        (w) => w.ratings && w.ratings.length > 0,
      );
      const avgRating =
        ratedWorklogs.length > 0
          ? Number(
              (
                ratedWorklogs.reduce((sum, w) => {
                  const wAvg =
                    w.ratings!.reduce((s, r) => s + r.value, 0) /
                    w.ratings!.length;
                  return sum + wAvg;
                }, 0) / ratedWorklogs.length
              ).toFixed(1),
            )
          : 0;

      return {
        id: m.id,
        name: m.user?.name || m.email,
        email: m.email,
        contribution: `${memberWorklogs.length} Worklogs`,
        rating: avgRating,
        taskCount: memberWorklogs.length,
        canRemove: true,
      };
    });

    return [ownerRow, ...acceptedMemberRows];
  }, [team, worklogs]);

  /* ── Derived: modal member options ───────────────────────────────────── */
  const memberOptions = useMemo<MemberOption[]>(() => {
    if (!team) return [];
    const teamData = team as TeamData;

    // Always include the team owner first (they are not a TeamMember record)
    const ownerOption: MemberOption = {
      memberId: `owner-${teamData.ownerId}`,
      userId: teamData.ownerId,
      displayName: `${teamData.owner?.name || teamData.owner?.email || "Team Leader"} (You)`,
    };

    const memberEntries = teamData.members
      .filter((m) => !!m.user?.id)
      .map((m) => ({
        memberId: m.id,
        userId: m.user!.id,
        displayName: m.user?.name || m.email,
      }));

    return [ownerOption, ...memberEntries];
  }, [team]);

  /* ── Deadline warnings → toasts ──────────────────────────────────────── */
  const deadlineWarnings = useMemo(
    () =>
      worklogRows
        .map((row) => {
          const info = getDeadlineStatus({
            deadline: row.deadline,
            status: row.status,
            completedAt: row.updatedAt,
          });
          return { row, info };
        })
        .filter(
          ({ info }) => info.status === "overdue" || info.status === "due_soon",
        ),
    [worklogRows],
  );

  useEffect(() => {
    deadlineWarnings.slice(0, 3).forEach(({ row, info }) => {
      if (notifiedRef.current.has(row.id)) return;
      notifiedRef.current.add(row.id);
      const dateLabel = row.deadline
        ? formatLocalDate(new Date(row.deadline))
        : "";
      if (info.status === "overdue") {
        toast.error(`Deadline ${dateLabel}`, {
          description: `${row.title} is ${info.label.toLowerCase()}`,
        });
      } else {
        toast.warning(`Deadline ${dateLabel}`, {
          description: `${row.title} is ${info.label.toLowerCase()}`,
        });
      }
    });
  }, [deadlineWarnings]);

  /* ── Handlers ────────────────────────────────────────────────────────── */

  const handleAssignTask = (task: AssignTaskFormState) => {
    if (!task.title || !task.description || !task.assignedTo) {
      toast.error("Missing Required Fields", {
        description: "Please fill in Title, Description, and Member.",
        duration: 2500,
      });
      return;
    }
    toast.promise(
      createWorklogMutation.mutateAsync({
        title: task.title,
        description: task.description,
        teamId,
        userId: task.assignedTo,
        deadline: task.deadline || undefined,
      }),
      {
        loading: "Assigning task…",
        success: () => {
          setShowAssign(false);
          return "Task assigned successfully";
        },
        error: (err) =>
          err instanceof Error ? err.message : "Failed to assign task",
      },
    );
  };

  const handleDeleteWorklog = (worklogId: string, worklogTitle: string) => {
    setWorklogToDelete({ id: worklogId, title: worklogTitle });
  };

  const confirmDeleteWorklog = () => {
    if (!worklogToDelete) return;
    const { id, title } = worklogToDelete;
    setWorklogToDelete(null);
    toast.promise(deleteWorklogMutation.mutateAsync({ worklogId: id, title }), {
      loading: `Deleting "${title}"…`,
      success: "Worklog deleted successfully",
      error: (err) =>
        err instanceof Error ? err.message : "Failed to delete worklog",
    });
  };

  const handleRemoveMember = (memberId: string, memberName: string) => {
    setMemberToRemove({ memberId, memberName });
  };

  const confirmRemoveMember = () => {
    if (!memberToRemove) return;
    const { memberId, memberName } = memberToRemove;
    setMemberToRemove(null);
    toast.promise(removeMemberMutation.mutateAsync({ memberId, memberName }), {
      loading: `Removing ${memberName}…`,
      success: `${memberName} removed successfully`,
      error: (err) =>
        err instanceof Error ? err.message : `Failed to remove ${memberName}`,
    });
  };

  const handleStatusChange = useCallback(
    async (worklogId: string, newStatus: ProgressStatus) => {
      toast.promise(
        updateStatusMutation.mutateAsync({ worklogId, newStatus }),
        {
          loading: "Updating status…",
          success: "Status updated",
          error: (err) =>
            err instanceof Error ? err.message : "Failed to update status",
        },
      );
    },
    [updateStatusMutation],
  );

  /* ── Early returns ───────────────────────────────────────────────────── */

  if (isLoading || worklogsLoading)
    return <LoadingState fullPage showBrand text="Loading team..." />;

  if (error) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : "An error occurred"}
        onRetry={() => refetch()}
      />
    );
  }

  if (!team) {
    return (
      <div className="flex items-center justify-center p-8">
        <div className="text-center">
          <h2 className="text-xl font-semibold dark:text-white text-gray-900 mb-2">
            Team Not Found
          </h2>
          <p className="dark:text-white/60 text-gray-500">
            The requested team could not be found.
          </p>
        </div>
      </div>
    );
  }

  const typedTeam = team as TeamData;
  const isOrgDeleted = !!typedTeam.organizationWasDeleted;

  /* ── Render ──────────────────────────────────────────────────────────── */

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <PageHeader
        showBrand={false}
        title={typedTeam.name}
        description={
          <span>
            Led by {typedTeam.owner?.name || typedTeam.owner?.email}
            {typedTeam.organization && (
              <>
                {" · "}
                <Link
                  href={`/organizations/${typedTeam.organization.id}`}
                  className="hover:underline dark:text-blue-300 text-blue-600"
                >
                  {typedTeam.organization.name}
                </Link>
              </>
            )}
          </span>
        }
        rightAction={
          <div className="flex items-center gap-2">
            <span className="rounded-full border dark:border-white/10 border-gray-200 dark:bg-white/5 bg-gray-50 px-3 py-1 text-xs dark:text-white/70 text-gray-600">
              {typedTeam.members.length + 1} members
            </span>
            <span className="rounded-full border dark:border-white/10 border-gray-200 dark:bg-white/5 bg-gray-50 px-3 py-1 text-xs dark:text-white/70 text-gray-600">
              {paginatedWorklogs?.meta.total ?? typedTeam._count?.worklogs ?? 0}{" "}
              worklogs
            </span>
            {deadlineWarnings.length > 0 && (
              <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-3 py-1 text-xs text-amber-200">
                {deadlineWarnings.length} deadline alerts
              </span>
            )}
          </div>
        }
      />

      {/* Read-only banner for org-deleted teams */}
      {isOrgDeleted && (
        <div className="flex items-start gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4">
          <AlertTriangle className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium text-amber-600 dark:text-amber-400">
              Read-only team
            </p>
            <p className="text-sm dark:text-amber-400/70 text-amber-700/80 mt-0.5">
              This team&apos;s organization was deleted. New worklogs,
              invitations, and credits updates are disabled. Open Team Settings
              to re-link this team to an organization and restore full access.
            </p>
          </div>
        </div>
      )}

      {stats.reviewPending > 0 && (
        <div className="flex items-start gap-3 rounded-lg border border-blue-500/30 bg-blue-500/10 p-4">
          <ClipboardList className="h-5 w-5 text-blue-400 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium text-blue-600 dark:text-blue-300">
              Review queue
            </p>
            <p className="text-sm text-blue-700/90 dark:text-blue-200/80 mt-0.5">
              {stats.reviewPending} completed worklog
              {stats.reviewPending !== 1 ? "s" : ""} awaiting your review.
            </p>
          </div>
        </div>
      )}

      {/* Stats */}
      <TeamStatsCards
        totalProgress={stats.avg}
        completedTasks={stats.completed}
        totalTasks={stats.total}
        dueSoonTasks={stats.dueSoon}
        overdueTasks={stats.overdue}
        isLoading={worklogsLoading}
      />

      {/* Worklog Table */}
      <Card className="border dark:border-white/10 border-gray-200 dark:bg-white/5 bg-gray-50 backdrop-blur-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-5 w-5 text-amber-400" />
              <CardTitle className="dark:text-white text-gray-900">
                Team Worklogs
              </CardTitle>
            </div>
            <Button
              onClick={() => setShowAssign(true)}
              className="bg-amber-400 hover:bg-amber-500 text-black font-semibold"
              size="sm"
              disabled={isOrgDeleted}
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Assign Task
            </Button>
          </div>
          <CardDescription className="dark:text-white/60 text-gray-500">
            Manage and review all worklogs submitted by team members
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TeamWorklogTable
            worklogs={worklogRows}
            teamId={teamId}
            isLoading={worklogsLoading}
            onDelete={handleDeleteWorklog}
            isDeleting={deleteWorklogMutation.isPending}
            currentUserId={session?.user?.id}
            onStatusChange={handleStatusChange}
            isStatusPending={updateStatusMutation.isPending}
            isReadOnly={isOrgDeleted}
          />
          <Pagination
            currentPage={worklogPage}
            totalPages={paginatedWorklogs?.meta.totalPages ?? 1}
            onPageChange={setWorklogPage}
            isLoading={worklogsLoading}
          />
        </CardContent>
      </Card>

      {/* Members Panel */}
      <TeamMembersPanel
        members={memberRows}
        isLoading={isLoading}
        onRemove={handleRemoveMember}
        isRemoving={removeMemberMutation.isPending}
      />

      {/* Rankings — only when at least one member has a rating */}
      {memberRows.some((m) => m.rating > 0) && (
        <Card className="border dark:border-white/10 border-gray-200 dark:bg-white/5 bg-gray-50 backdrop-blur-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-amber-400" />
              <CardTitle className="dark:text-white text-gray-900">
                Member Rankings
              </CardTitle>
            </div>
            <CardDescription className="dark:text-white/60 text-gray-500">
              Ranked by average worklog rating
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="divide-y dark:divide-white/5 divide-gray-100">
              {[...memberRows]
                .sort((a, b) => b.rating - a.rating)
                .map((member, i) => {
                  const medal =
                    i === 0
                      ? "🥇"
                      : i === 1
                        ? "🥈"
                        : i === 2
                          ? "🥉"
                          : `${i + 1}.`;
                  return (
                    <div
                      key={member.id}
                      className="flex items-center justify-between py-3 px-2"
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-8 text-center text-sm">{medal}</span>
                        <span className="dark:text-white/90 text-gray-800 font-medium">
                          {member.name}
                        </span>
                      </div>
                      <span className="font-semibold tabular-nums dark:text-amber-300 text-amber-700">
                        {member.rating > 0 ? `${member.rating}/10` : "—"}
                      </span>
                    </div>
                  );
                })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Assign Task Modal */}
      <AssignTaskModal
        open={showAssign}
        onOpenChange={setShowAssign}
        members={memberOptions}
        onSubmit={handleAssignTask}
        isSubmitting={createWorklogMutation.isPending}
      />

      {/* Remove Member Confirmation */}
      <AlertDialog
        open={!!memberToRemove}
        onOpenChange={(open) => !open && setMemberToRemove(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove Team Member</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to remove{" "}
              <strong>{memberToRemove?.memberName}</strong> from this team? They
              will lose access to all team worklogs.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={confirmRemoveMember}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Worklog Confirmation */}
      <AlertDialog
        open={!!worklogToDelete}
        onOpenChange={(open) => !open && setWorklogToDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Worklog</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to permanently delete{" "}
              <strong>&quot;{worklogToDelete?.title}&quot;</strong>? This action
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-red-600 hover:bg-red-700 text-white"
              onClick={confirmDeleteWorklog}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
