import { modulesFor } from '@/lib/glosses';
import { useNavigate } from 'react-router-dom';
import { useStages } from '@/hooks/useStages';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Loader2, Upload, ChevronRight } from 'lucide-react';
import { useDialect } from '@/contexts/DialectContext';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { AdminHeader } from "@/components/admin/AdminHeader";
import { adminMain } from "@/components/admin/adminPage";
import { AdminLoadFailed } from "@/components/admin/AdminLoadFailed";

interface LessonRow {
  id: string;
  title: string;
  title_arabic: string | null;
  stage_id: string;
  lesson_number: number;
  display_order: number;
  icon: string;
  status: string;
  source_key: string | null;
  review_status: string;
  dialect_module: string;
  vocabulary_words: { id: string }[];
}

const Stages = () => {
  const navigate = useNavigate();
  const { isAdmin } = useAdminAuth();
  const { data: stages, isLoading: stagesLoading, error: stagesError, refetch: refetchStages } = useStages();
  const { activeDialect } = useDialect();

  // Fetch real lessons from the lessons table, filtered by dialect
  const { data: lessons, isLoading: lessonsLoading, error: lessonsError, refetch: refetchLessons } = useQuery({
    queryKey: ['admin-lessons', activeDialect],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('lessons')
        .select('id, title, title_arabic, stage_id, lesson_number, display_order, icon, status, source_key, review_status, dialect_module, vocabulary_words(id)')
        .in('dialect_module', modulesFor(activeDialect))
        .order('display_order', { ascending: true });
      if (error) throw error;
      return (data ?? []) as unknown as LessonRow[];
    },
  });

  const isLoading = stagesLoading || lessonsLoading;

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  // Group lessons by stage_id
  const lessonsByStage = new Map<string, LessonRow[]>();
  lessons?.forEach(lesson => {
    const existing = lessonsByStage.get(lesson.stage_id) || [];
    existing.push(lesson);
    lessonsByStage.set(lesson.stage_id, existing);
  });

  return (
    <div className="min-h-screen bg-background">
      <AdminHeader
        title="Curriculum"
        actions={
          isAdmin && (
                      <Button onClick={() => navigate('/admin/lessons/import')}>
                        <Upload className="h-4 w-4 me-2" />
                        Import Lesson Plan
                      </Button>
          )
        }
      />

      <main className={`${adminMain("default")} space-y-6`}>
        {(stagesError && !stages) || (lessonsError && !lessons) ? (
          <AdminLoadFailed
            what="the curriculum"
            error={stagesError ?? lessonsError}
            onRetry={() => {
              void refetchStages();
              void refetchLessons();
            }}
          />
        ) : stages?.map(stage => {
          const stageLessons = lessonsByStage.get(stage.id) || [];

          return (
            <Card key={stage.id}>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>
                      {stage.stage_number > 0 ? `Stage ${stage.stage_number}: ` : ''}
                      {stage.name}
                      {stage.name_arabic && (
                        <span className="text-muted-foreground font-arabic me-2"> · {stage.name_arabic}</span>
                      )}
                    </CardTitle>
                    {stage.cefr_level && (
                      <CardDescription>{stage.cefr_level}</CardDescription>
                    )}
                  </div>
                  <span className="text-sm text-muted-foreground">
                    {stageLessons.length} {stageLessons.length === 1 ? 'lesson' : 'lessons'}
                  </span>
                </div>
                {stage.description && (
                  <p className="text-sm text-muted-foreground mt-1">{stage.description}</p>
                )}
              </CardHeader>
              <CardContent>
                {stageLessons.length > 0 ? (
                  <div className="space-y-2">
                    {stageLessons.map(lesson => (
                      <button
                        key={lesson.id}
                        className="w-full flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border hover:bg-muted/50 transition-colors text-start"
                        onClick={() => navigate(`/admin/lessons/${lesson.id}/words`)}
                      >
                        <div className="flex items-center gap-3">
                          <span className="text-2xl">{lesson.icon}</span>
                          <div>
                            <p className="font-medium">
                              Lesson {lesson.lesson_number}: {lesson.title}
                            </p>
                            {lesson.title_arabic && (
                              <p className="text-sm text-muted-foreground font-arabic">{lesson.title_arabic}</p>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {lesson.source_key && lesson.review_status !== 'reviewed' && (
                            <Badge variant="outline" className="text-xs">Not read by a person</Badge>
                          )}
                          <Badge variant={lesson.status === 'published' ? 'default' : 'secondary'} className="text-xs">
                            {lesson.status}
                          </Badge>
                          <span className="text-sm text-muted-foreground">
                            {lesson.vocabulary_words?.length || 0} words
                          </span>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No lessons yet. Use the Curriculum Builder to create lessons.
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </main>
    </div>
  );
};

export default Stages;
