import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminHeader } from "@/components/admin/AdminHeader";
import { adminMain } from "@/components/admin/adminPage";
import { AdminLoadFailed } from "@/components/admin/AdminLoadFailed";
import { Input } from "@/components/ui/input";

interface ErrorRow {
  id: string;
  user_id: string | null;
  source: string;
  route: string | null;
  function_name: string | null;
  message: string;
  stack: string | null;
  user_agent: string | null;
  meta: Record<string, unknown> | null;
  created_at: string;
}

const AdminErrors = () => {
  const [rows, setRows] = useState<ErrorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<{ message: string } | null>(null);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "client" | "edge">("all");

  const load = async () => {
    setLoading(true);
    let q = supabase
      .from("client_errors")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);
    if (filter !== "all") q = q.eq("source", filter);
    const { data, error } = await q;
    setFailed(error);
    if (!error) {
      setRows((data ?? []) as unknown as ErrorRow[]);
    }
    setLoading(false);
  };

  useEffect(() => {
    void load();
     
  }, [filter]);

  const clearOlderThan = async (days: number) => {
    if (!confirm(`Delete all errors older than ${days} day(s)?`)) return;
    const cutoff = new Date(Date.now() - days * 86400_000).toISOString();
    const { error } = await supabase.from("client_errors").delete().lt("created_at", cutoff);
    if (error) toast.error(error.message);
    else {
      toast.success("Cleared older errors");
      void load();
    }
  };

  const needle = search.trim().toLowerCase();
  const shown = needle
    ? rows.filter((r) =>
        [r.message, r.function_name, r.route].some((field) => field?.toLowerCase().includes(needle)),
      )
    : rows;

  return (
    <div className="min-h-screen bg-background">
      <AdminHeader
        width="wide"
        title="Error Log"
        subtitle="The last 200 exceptions from the app and the edge functions, newest first."
        actions={
          <>
          <Button variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4 me-1" /> Refresh
          </Button>
          <Button variant="outline" size="sm" onClick={() => void clearOlderThan(7)}>
            <Trash2 className="h-4 w-4 me-1" /> Clear &gt;7d
          </Button>
          </>
        }
      />
      <main className={adminMain("wide")}>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["all", "client", "edge"] as const).map((f) => (
          <Button
            key={f}
            size="sm"
            aria-pressed={filter === f}
            variant={filter === f ? "default" : "outline"}
            onClick={() => setFilter(f)}
          >
            {f}
          </Button>
        ))}
        <Input
          type="search"
          aria-label="Search errors"
          placeholder="Search message, function or route"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full sm:ms-auto sm:w-72"
        />
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      ) : failed ? (
        <AdminLoadFailed what="errors" error={failed} onRetry={() => void load()} />
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">No errors logged.</p>
      ) : shown.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nothing matches “{search.trim()}”.</p>
      ) : (
        <div className="space-y-2">
          {shown.map((r) => (
            <details key={r.id} className="border rounded-lg p-3 bg-card">
              <summary className="flex cursor-pointer flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                <span
                  className="rounded bg-muted px-2 py-0.5 text-xs"
                >
                  {r.source}
                  {r.function_name ? `:${r.function_name}` : ""}
                </span>
                <span className="text-muted-foreground text-xs">
                  {new Date(r.created_at).toLocaleString()}
                </span>
                <span className="min-w-0 flex-1 basis-full break-words font-medium line-clamp-2 sm:basis-0">{r.message}</span>
              </summary>
              <div className="mt-3 space-y-2 text-xs">
                {r.route && <div><strong>Route:</strong> {r.route}</div>}
                {r.user_id && <div><strong>User:</strong> {r.user_id}</div>}
                {r.user_agent && <div className="text-muted-foreground">{r.user_agent}</div>}
                {r.stack && (
                  <pre className="bg-muted p-2 rounded whitespace-pre-wrap overflow-auto max-h-64">
                    {r.stack}
                  </pre>
                )}
                {r.meta && Object.keys(r.meta).length > 0 && (
                  <pre className="bg-muted p-2 rounded whitespace-pre-wrap overflow-auto max-h-32">
                    {JSON.stringify(r.meta, null, 2)}
                  </pre>
                )}
              </div>
            </details>
          ))}
        </div>
      )}
      </main>
    </div>
  );
};

export default AdminErrors;
