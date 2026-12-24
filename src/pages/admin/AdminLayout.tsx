import { useEffect } from 'react';
import { useNavigate, Outlet, useLocation } from 'react-router-dom';
import { useAdminAuth } from '@/hooks/useAdminAuth';
import { Loader2 } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { TranscriptionStatusBanner } from '@/components/admin/TranscriptionStatusBanner';
import { TranscriptionJobProvider } from '@/contexts/TranscriptionJobContext';
import { useDialect } from '@/contexts/DialectContext';
import AlertsBell from '@/components/admin/AlertsBell';
import { canAccessContentReviewerAdminPath } from '@/lib/rbac';

const DIALECTS = ['Gulf', 'Egyptian', 'Yemeni'] as const;

const AdminLayout = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, isAdmin, isContentReviewer, isRecorder, loading } = useAdminAuth();
  const { toast } = useToast();
  const { activeDialect, setDialect } = useDialect();
  const hasAnyPrivilegedRole = isAdmin || isRecorder || isContentReviewer;
  const hasGeneralAdminAccess = isAdmin || isRecorder;
  const hasContentReviewerAccess = isContentReviewer && canAccessContentReviewerAdminPath(location.pathname);
  const hasAccess = hasGeneralAdminAccess || hasContentReviewerAccess;

  useEffect(() => {
    if (!loading) {
      if (!user) {
        navigate('/admin/login');
      } else if (!hasAccess) {
        toast({
          variant: 'destructive',
          title: 'Access Denied',
          description: 'You do not have permission to access this admin section.',
        });
        navigate(hasAnyPrivilegedRole ? '/admin' : '/admin/login', { replace: true });
      }
    }
  }, [user, hasAccess, hasAnyPrivilegedRole, loading, navigate, toast]);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Checking permissions...</p>
        </div>
      </div>
    );
  }

  if (!user || !hasAccess) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Redirecting…</p>
        </div>
      </div>
    );
  }


  return (
    /*
     * Admin opts back out of the page's RTL.
     *
     * `<html dir="rtl">` is right for the learner app, whose chrome is Arabic —
     * but admin is English by design, and English prose in an RTL container is
     * right-aligned, with every icon gap and every chevron on the wrong side.
     * One attribute here is the whole fix, and it is why the mirroring sweep
     * left `src/pages/admin` and the shadcn primitives alone: inside this
     * subtree the physical `mr-`/`ml-` classes they use are correct again.
     */
    <div dir="ltr">
      {/* Which dialect module every page below is working on. */}
      <div className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-2 px-4 py-0.5 text-sm sm:px-6">
          <span className="font-medium">{activeDialect} Arabic Module</span>
          <div className="-me-1.5 flex" role="group" aria-label="Switch dialect">
            {DIALECTS.filter((d) => d !== activeDialect).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDialect(d)}
                className="min-h-11 rounded px-1.5 text-xs sm:px-3 sm:text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {d} Arabic
              </button>
            ))}
          </div>
        </div>
      </div>
      <TranscriptionJobProvider>
        <Outlet />
        <TranscriptionStatusBanner />
        {isAdmin && <AlertsBell />}
      </TranscriptionJobProvider>
    </div>
  );
};

export default AdminLayout;
