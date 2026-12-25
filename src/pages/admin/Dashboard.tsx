import { modulesFor } from '@/lib/glosses';
import { Link, useNavigate } from 'react-router-dom';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { useLessons } from '@/hooks/useLessons';
import { Button } from '@/components/ui/button';
import { Activity, AlertTriangle, BookMarked, BookOpen, GraduationCap, Languages, Laugh, LayoutGrid, Loader2, LogOut, MessageCircle, PlayCircle, Plus, Settings, Sparkles, Ticket, TrendingUp, Upload, type LucideIcon } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { useDialect } from '@/contexts/DialectContext';
import { AdminLoadFailed } from '@/components/admin/AdminLoadFailed';
import { ADMIN_WIDTHS, adminMain } from '@/components/admin/adminPage';

interface Tool {
  title: string;
  body: string;
  to: string;
  icon: LucideIcon;
  /** How many items are waiting there. Null when it could not be counted. */
  waiting?: number | null;
}

const ADMIN_GROUPS: { title: string; tools: Tool[] }[] = [
  {
    title: 'Check and publish',
    tools: [
      { title: 'Manage Videos', body: 'Add, review and publish Discover videos', to: '/admin/videos', icon: PlayCircle },
      { title: 'Set Phrases', body: 'Situational phrases: greetings, eid, condolences', to: '/admin/set-phrases', icon: MessageCircle },
      { title: 'Beta Feedback', body: 'Bugs, ideas and praise from beta testers', to: '/admin/feedback', icon: MessageCircle },
    ],
  },
  {
    title: 'Lessons',
    tools: [
      { title: 'Curriculum Builder', body: 'Chat with AI to create lessons, vocabulary and flashcards', to: '/admin/curriculum-builder', icon: Sparkles },
      { title: 'Import Lesson Plan', body: 'Upload an xlsx lesson plan to create lessons with vocabulary', to: '/admin/lessons/import', icon: Upload },
      { title: 'Curriculum', body: 'Stages, lessons and vocabulary', to: '/admin/curriculum', icon: GraduationCap },
      { title: 'Curriculum Coverage', body: 'What the AI has already taught, to avoid duplicates', to: '/admin/coverage', icon: LayoutGrid },
      { title: 'Manage Topics', body: 'Legacy topic management', to: '/admin/topics', icon: Settings },
    ],
  },
  {
    title: 'Stories and clips',
    tools: [
      { title: 'Interactive Stories', body: 'Choose-your-adventure stories', to: '/admin/stories', icon: BookMarked },
      { title: 'Reading Library', body: 'Authentic stories for reading practice', to: '/admin/reading-library', icon: BookOpen },
      { title: 'Trending Videos', body: 'Find trending YouTube videos to add', to: '/admin/trending', icon: TrendingUp },
      { title: 'Memes', body: 'Curate memes, with their text and audio', to: '/admin/memes', icon: Laugh },
    ],
  },
  {
    title: 'Language rules',
    tools: [
      { title: 'Dialect Rulebook', body: 'Review AI-drafted dialect rules that steer every generation', to: '/admin/dialect-rules', icon: Languages },
      { title: 'Interference Rulebook', body: "How Arabic shapes learners' English", to: '/admin/interference-rules', icon: Languages },
    ],
  },
  {
    title: 'App health and people',
    tools: [
      { title: 'Feature Metrics', body: 'Error rates and leak scores per feature and dialect', to: '/admin/metrics', icon: Activity },
      { title: 'Error Log', body: 'App and edge function exceptions with stack traces', to: '/admin/errors', icon: AlertTriangle },
      { title: 'Beta Invite Codes', body: 'One-time or multi-use codes for closed-beta signups', to: '/admin/invite-codes', icon: Ticket },
    ],
  },
];

const REVIEWER_TOOLS: Tool[] = [
  { title: 'Manage Video Content', body: 'Edit transcripts, translations and cultural context', to: '/admin/videos', icon: PlayCircle },
  { title: 'Set Phrases', body: 'Review translations and cultural notes', to: '/admin/set-phrases', icon: MessageCircle },
  { title: 'Dialect Rulebook', body: 'Review and update dialect rules', to: '/admin/dialect-rules', icon: Languages },
];

const ToolGroup = ({ title, tools }: { title: string; tools: Tool[] }) => (
  <section>
    <h2 className="border-b border-foreground pb-1.5 font-heading text-lg font-bold">{title}</h2>
    <ul>
      {tools.map(({ title: name, body, to, icon: Icon, waiting }) => (
        <li key={to} className="border-b border-border">
          <Link
            to={to}
            className="group flex min-h-[60px] items-center gap-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
            <span className="min-w-0 flex-1">
              <h3 className="text-base font-medium leading-snug underline-offset-4 group-hover:underline">{name}</h3>
              <span className="block text-sm text-muted-foreground">{body}</span>
            </span>
            {!!waiting && <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-sm font-medium">{waiting} waiting</span>}
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

const RoleNote = ({ title, children }: { title: string; children: string }) => (
  <div className="border-s-4 border-foreground ps-4">
    <h3 className="text-base font-medium">{title}</h3>
    <p className="text-sm text-muted-foreground">{children}</p>
  </div>
);

const Stat = ({ label, value, note }: { label: string; value: number | string; note?: string }) => (
  <div>
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className="font-heading text-2xl font-bold tabular-nums">{value}</p>
    {note && <p className="text-xs text-muted-foreground">{note}</p>}
  </div>
);

const Dashboard = () => {
  const navigate = useNavigate();
  const { activeDialect } = useDialect();
  const { user, isAdmin, isContentReviewer, isRecorder, role, signOut, loading: authLoading } = useAdminAuth();
  const { data: lessons, isLoading: lessonsLoading, error: lessonsError, refetch: refetchLessons } = useLessons();

  // Get total word count for the active dialect
  const { data: totalWords } = useQuery({
    queryKey: ['word-count-total', activeDialect],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('vocabulary_words')
        .select('id', { count: 'exact', head: true })
        .in('dialect_module', modulesFor(activeDialect));

      if (error) throw error;
      return count || 0;
    },
  });

  const handleSignOut = async () => {
    await signOut();
    navigate('/admin/login');
  };

  // The flywheel's north-star numbers: corrections banked, and minutes of
  // gold (native-corrected) audio per the improvement plan. Resilient by
  // design — on any error the figure shows a dash rather than failing the page.
  const { data: flywheel } = useQuery({
    queryKey: ['flywheel-stats'],
    enabled: isAdmin,
    retry: false,
    queryFn: async () => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- training_examples is service-role-first and absent from the generated types
      const te = () => supabase.from('training_examples' as any) as any;
      try {
        const [all, goldRows, audio] = await Promise.all([
          te().select('id', { count: 'exact', head: true }),
          te().select('id', { count: 'exact', head: true }).eq('tier', 'gold'),
          te()
            .select('audio_start_ms, audio_end_ms')
            .eq('tier', 'gold')
            .not('audio_path', 'is', null)
            .limit(10000),
        ]);
        if (all.error || goldRows.error || audio.error) return null;
        const ms = ((audio.data ?? []) as Array<{ audio_start_ms: number | null; audio_end_ms: number | null }>)
          .reduce((sum, row) => sum + Math.max(0, (row.audio_end_ms ?? 0) - (row.audio_start_ms ?? 0)), 0);
        return { total: all.count ?? 0, gold: goldRows.count ?? 0, goldAudioMinutes: Math.round(ms / 60_000) };
      } catch {
        return null;
      }
    },
  });

  // What is waiting for a person. A count that fails shows no figure at all,
  // because "0 waiting" would be a claim.
  const { data: queues } = useQuery({
    queryKey: ['admin-waiting', activeDialect, isAdmin],
    enabled: isAdmin || isContentReviewer,
    retry: false,
    queryFn: async () => {
      const [videos, phrases, feedback] = await Promise.all([
        supabase
          .from('discover_videos')
          .select('id', { count: 'exact', head: true })
          .eq('published', false)
          .eq('transcription_status', 'completed'),
        supabase
          .from('set_phrases')
          .select('id', { count: 'exact', head: true })
          .eq('dialect', activeDialect)
          .neq('status', 'published'),
        isAdmin
          ? supabase.from('beta_feedback').select('id', { count: 'exact', head: true }).eq('status', 'new')
          : null,
      ]);
      const read = (r: { count: number | null; error: unknown } | null) => (r && !r.error ? r.count : null);
      return {
        '/admin/videos': read(videos),
        '/admin/set-phrases': read(phrases),
        '/admin/feedback': read(feedback),
      } as Record<string, number | null>;
    },
  });
  const withWaiting = (tools: Tool[]) => tools.map((tool) => ({ ...tool, waiting: queues?.[tool.to] }));

  if (authLoading || lessonsLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const wordCount = totalWords ?? '—';
  const lessonCount = lessons?.length ?? '—';
  const average =
    totalWords === undefined || !lessons ? '—' : lessons.length ? Math.round(totalWords / lessons.length) : 0;
  const roleLabel = isAdmin
    ? 'Admin'
    : isContentReviewer
      ? 'Content Reviewer'
      : isRecorder
        ? 'Recorder'
        : '';

  return (
    <div className="min-h-screen bg-background">
      <header className={`${ADMIN_WIDTHS.wide} pt-6`}>
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-foreground pb-4">
          <div className="min-w-0">
            <h1 className="font-heading text-2xl font-bold leading-tight sm:text-3xl">{roleLabel} Dashboard</h1>
            <p className="mt-1 truncate text-sm text-muted-foreground">{user?.email}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => navigate('/')}>
              <BookOpen className="h-4 w-4 me-2" />
              View App
            </Button>
            <Button variant="ghost" onClick={handleSignOut}>
              <LogOut className="h-4 w-4 me-2" />
              Sign Out
            </Button>
          </div>
        </div>
      </header>

      <main className={`${adminMain('wide')} space-y-10`}>
        {isAdmin && (
          <div className="grid items-start gap-x-10 gap-y-8 lg:grid-cols-2">
            {[ADMIN_GROUPS.filter((_, i) => i % 2 === 0), ADMIN_GROUPS.filter((_, i) => i % 2 === 1)].map((column, i) => (
              <div key={i} className="space-y-8">
                {column.map((group) => (
                  <ToolGroup key={group.title} title={group.title} tools={withWaiting(group.tools)} />
                ))}
              </div>
            ))}
          </div>
        )}

        {isRecorder && !isAdmin && (
          <RoleNote title="Recorder Access">
            You can add new words and record audio. Click any topic below to add or edit words.
          </RoleNote>
        )}

        {isContentReviewer && !isAdmin && !isRecorder && (
          <>
            <RoleNote title="Content Reviewer Access">
              You can update transcripts, translations, cultural notes, and dialect rules.
            </RoleNote>
            <ToolGroup title="Yours to check" tools={withWaiting(REVIEWER_TOOLS)} />
          </>
        )}

        <section>
          <h2 className="border-b border-foreground pb-1.5 font-heading text-lg font-bold">Lessons Overview</h2>
          <div className="grid grid-cols-2 gap-x-4 gap-y-5 border-b border-border py-4 sm:grid-cols-4">
            <Stat label="Total Lessons" value={lessonCount} />
            <Stat label="Total Words" value={wordCount} />
            <Stat label="Average Words/Lesson" value={average} />
            {isAdmin && (
              <Stat
                label="Flywheel · gold audio"
                value={flywheel ? `${flywheel.goldAudioMinutes} min` : '—'}
                note={flywheel ? `${flywheel.gold} gold of ${flywheel.total} banked corrections` : undefined}
              />
            )}
          </div>
          {lessonsError && !lessons ? (
            <AdminLoadFailed what="the lessons" error={lessonsError} onRetry={() => void refetchLessons()} />
          ) : lessons && lessons.length > 0 ? (
            <>
              <p className="pt-3 text-sm text-muted-foreground">
                {isAdmin
                  ? 'Click a lesson to manage its vocabulary words'
                  : 'Click a lesson to add words or record audio'}
              </p>
              <ul className="grid gap-x-10 sm:grid-cols-2">
                {lessons.map((lesson) => (
                  <li key={lesson.id} className="border-b border-border">
                    <Link
                      to={`/admin/lessons/${lesson.id}/words`}
                      className="group flex min-h-[60px] items-center gap-3 py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <span className="w-8 shrink-0 text-center text-2xl">{lesson.icon}</span>
                      <span className="min-w-0 flex-1">
                        <h4 className="text-base font-medium leading-snug underline-offset-4 group-hover:underline">{lesson.name}</h4>
                        <span className="block text-sm text-muted-foreground">{lesson.word_count || 0} words</span>
                      </span>
                      <span className="max-w-[45%] font-arabic text-muted-foreground" lang="ar" dir="rtl">
                        {lesson.name_arabic}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              {isAdmin ? (
                <>
                  <p>No lessons yet. Use the Curriculum Builder or import a lesson plan to get started.</p>
                  <Button className="mt-4" onClick={() => navigate('/admin/curriculum-builder')}>
                    <Plus className="h-4 w-4 me-2" />
                    Create Lesson
                  </Button>
                </>
              ) : (
                <p>No lessons available. Ask an admin to create lessons first.</p>
              )}
            </div>
          )}
        </section>
      </main>
    </div>
  );
};

export default Dashboard;
