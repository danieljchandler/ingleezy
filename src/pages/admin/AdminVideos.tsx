import { useNavigate } from "react-router-dom";
import { useAdminDiscoverVideos, useDeleteDiscoverVideo, useTogglePublish, type DiscoverVideo } from "@/hooks/useDiscoverVideos";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2, Plus, Edit, Trash2, Eye, EyeOff, DownloadCloud } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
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
import { useState } from "react";
import { formatDuration } from "@/lib/videoEmbed";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { adminMain } from "@/components/admin/adminPage";
import { AdminLoadFailed } from "@/components/admin/AdminLoadFailed";
import { Input } from "@/components/ui/input";

type VideoGroup = "all" | "ready" | "working" | "failed" | "draft" | "published";

/** The one place a video is in its life. Every video falls in exactly one group. */
const groupOf = (v: DiscoverVideo): Exclude<VideoGroup, "all"> => {
  if (v.published) return "published";
  if (v.transcription_status === "completed") return "ready";
  if (v.transcription_status === "failed") return "failed";
  if (v.transcription_status === "pending" || v.transcription_status === "processing") return "working";
  return "draft";
};

const GROUPS: { key: VideoGroup; label: string }[] = [
  { key: "all", label: "All" },
  { key: "ready", label: "To review" },
  { key: "working", label: "In progress" },
  { key: "failed", label: "With errors" },
  { key: "draft", label: "Unprocessed" },
  { key: "published", label: "Live" },
];

const AdminVideos = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const qc = useQueryClient();
  const { data: videos, isLoading, isError, error, refetch } = useAdminDiscoverVideos();
  const deleteMutation = useDeleteDiscoverVideo();
  const togglePublish = useTogglePublish();
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<VideoGroup>("all");
  const [syncing, setSyncing] = useState(false);

  /**
   * Pull Hakiya's published clips in as secondary immersion content.
   *
   * The function is a snapshot copier keyed on Hakiya's own UUIDs, so running
   * this twice updates rather than duplicates — which is why it can be a plain
   * button with no confirmation. What it reports back is the pair that
   * matters: how many landed, and how many were skipped because the remote row
   * had drifted (no id, no embed_url). A silent "done" would hide a bridge
   * that had quietly stopped copying anything.
   */
  const syncFromHakiya = async () => {
    setSyncing(true);
    const { data, error } = await supabase.functions.invoke("sync-hakiya-videos", { body: {} });
    setSyncing(false);

    if (error || !data?.success) {
      // On a non-2xx, supabase-js leaves `data` null and hands the raw
      // response over on `error.context` — so the function's own reason for
      // refusing is only reachable by reading that body back.
      const ctx = (error as { context?: Response } | null)?.context;
      let failure = (data as { error?: string; detail?: string } | null) ?? null;
      if (!failure && ctx && typeof ctx === "object" && "status" in ctx) {
        try {
          failure = (await (ctx as Response).clone().json()) as { error?: string; detail?: string };
        } catch {
          // Not JSON — the generic message below is all there is to say.
        }
      }
      toast({
        variant: "destructive",
        title: failure?.error === "bridge_not_configured"
          ? "Hakiya bridge is not configured"
          : "Sync failed",
        description: failure?.detail ?? error?.message ?? "The sync did not complete.",
      });
      return;
    }

    const { synced = 0, skipped = 0 } = data as { synced?: number; skipped?: number };
    toast({
      title: `Synced ${synced} video${synced === 1 ? "" : "s"} from Hakiya`,
      description: skipped > 0 ? `${skipped} skipped — the remote rows were incomplete.` : undefined,
    });
    void qc.invalidateQueries({ queryKey: ["admin-discover-videos"] });
  };

  const counts = (videos ?? []).reduce<Partial<Record<VideoGroup, number>>>((acc, v) => {
    acc[groupOf(v)] = (acc[groupOf(v)] ?? 0) + 1;
    return acc;
  }, {});
  const needle = search.trim().toLowerCase();
  const shown = (videos ?? []).filter(
    (v) =>
      (group === "all" || groupOf(v) === group) &&
      (!needle ||
        [v.title, v.title_arabic, v.dialect, v.platform].some((field) => field?.toLowerCase().includes(needle))),
  );

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <AdminHeader
        title="Manage Videos"
        subtitle="Add a clip, check its transcript, then publish it to Discover."
        actions={
          <>
            <Button variant="outline" onClick={() => void syncFromHakiya()} disabled={syncing}>
              {syncing ? (
                <Loader2 className="h-4 w-4 me-2 animate-spin" />
              ) : (
                <DownloadCloud className="h-4 w-4 me-2" />
              )}
              Sync from Hakiya
            </Button>
            <Button onClick={() => navigate("/admin/videos/new")}>
              <Plus className="h-4 w-4 me-2" />
              Add Video
            </Button>
          </>
        }
      />

      <main className={adminMain()}>
        {!!videos?.length && (
          <div className="mb-5 space-y-3">
            <Input
              type="search"
              aria-label="Search videos"
              placeholder="Search by title, dialect or platform"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-11"
            />
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by state">
              {GROUPS.filter(({ key }) => key === "all" || key === group || counts[key]).map(({ key, label }) => (
                <Button
                  key={key}
                  size="sm"
                  aria-pressed={group === key}
                  variant={group === key ? "default" : "outline"}
                  onClick={() => setGroup(key)}
                >
                  {label} {key === "all" ? videos.length : counts[key] ?? 0}
                </Button>
              ))}
            </div>
          </div>
        )}
        {isError && !videos ? (
          <AdminLoadFailed what="the videos" error={error} onRetry={() => void refetch()} />
        ) : videos && videos.length > 0 ? (
          shown.length > 0 ? (
            <ul className="border-t border-border">
              {shown.map((video) => {
                const failed = video.transcription_status === "failed";
                return (
                  <li key={video.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-border py-3 sm:flex-nowrap">
                    {video.thumbnail_url ? (
                      <img src={video.thumbnail_url} alt="" className="h-14 w-24 shrink-0 rounded bg-muted object-cover" />
                    ) : (
                      <div className="h-14 w-24 shrink-0 rounded bg-muted" />
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="break-words text-base font-medium leading-snug" dir="auto">
                        {video.title}
                      </h3>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        <span>{video.dialect}</span> · <span>{video.difficulty}</span> ·{" "}
                        <span className="capitalize">{video.platform}</span>
                        {!!video.duration_seconds && <> · {formatDuration(video.duration_seconds)}</>}
                      </p>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <Badge variant={video.published ? "default" : "secondary"}>
                          {video.published ? "Published" : "Draft"}
                        </Badge>
                        {/* Bridged rows are Hakiya's, not ours: editing one is
                            pointless because the next sync overwrites it. */}
                        {video.source === "hakiya" && <Badge variant="outline">Hakiya</Badge>}
                        {video.transcription_status === "pending" && <Badge variant="outline">Queued</Badge>}
                        {video.transcription_status === "processing" && (
                          <Badge variant="outline">
                            <Loader2 className="me-1 h-3 w-3 animate-spin" />
                            Transcribing
                          </Badge>
                        )}
                        {failed && <Badge variant="destructive">Failed</Badge>}
                        {video.transcription_status === "completed" && !video.published && (
                          <Badge variant="outline" className="border-success/40 text-success">
                            Ready to review
                          </Badge>
                        )}
                      </div>
                      {/* The reason, not just the word: "Failed" alone left an
                          admin guessing whether to retry or pick another clip. */}
                      {failed && video.transcription_error && (
                        <p className="mt-1.5 line-clamp-3 break-words text-sm text-destructive" title={video.transcription_error}>
                          {video.transcription_error}
                        </p>
                      )}
                    </div>
                    <div className="flex w-full justify-end gap-1 sm:w-auto">
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11"
                        aria-label={`${video.published ? "Unpublish" : "Publish"} ${video.title}`}
                        title={video.published ? "Unpublish" : "Publish"}
                        onClick={() =>
                          togglePublish.mutate(
                            { id: video.id, published: !video.published },
                            {
                              onSuccess: () => toast({ title: video.published ? "Unpublished" : "Published" }),
                              onError: (err) =>
                                toast({
                                  variant: "destructive",
                                  title: video.published ? "Could not unpublish" : "Could not publish",
                                  description: (err as { message?: string }).message,
                                }),
                            },
                          )
                        }
                      >
                        {video.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11"
                        aria-label={`Edit ${video.title}`}
                        title="Edit"
                        onClick={() => navigate(`/admin/videos/${video.id}/edit`)}
                      >
                        <Edit className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-11 w-11 text-destructive hover:text-destructive"
                        aria-label={`Delete ${video.title}`}
                        title="Delete"
                        onClick={() => setDeleteId(video.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-10 text-center text-muted-foreground">
              {needle ? `Nothing matches “${search.trim()}” here.` : "None in this group."}
            </p>
          )
        ) : (
          <Card>
            <CardContent className="py-12 text-center">
              <p className="text-muted-foreground mb-4">No videos yet. Add your first video!</p>
              <Button onClick={() => navigate("/admin/videos/new")}>
                <Plus className="h-4 w-4 me-2" />
                Add Video
              </Button>
            </CardContent>
          </Card>
        )}
      </main>

      <AlertDialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Video?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this video. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (deleteId) {
                  deleteMutation.mutate(deleteId, {
                    onSuccess: () => {
                      toast({ title: "Video deleted" });
                      setDeleteId(null);
                    },
                    onError: (err: any) => {
                      toast({ variant: "destructive", title: "Error", description: err.message });
                    },
                  });
                }
              }}
            >
              {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default AdminVideos;
