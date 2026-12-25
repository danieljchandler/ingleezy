import { useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AppShell } from "@/components/layout/AppShell";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChevronOpen } from "@/components/shared/DirectionalIcon";
import { Button } from "@/components/ui/button";

const DOORS = [
  { to: "/", label: "الرئيسية" },
  { to: "/discover", label: "اكتشف" },
  { to: "/my-words", label: "كلماتي" },
  { to: "/me", label: "كل الأدوات" },
];

const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    document.title = "الصفحة غير موجودة - إنجليزي";
    console.warn("404: route not found:", location.pathname);
  }, [location.pathname]);

  return (
    <AppShell>
      <PageHeader
        title="لم نجد هذه الصفحة"
        word="Lost?"
        subtitle="قد يكون في الرابط خطأ، أو نُقلت الصفحة إلى مكان آخر. جرّب أحد هذه:"
      />
      <nav aria-label="صفحات أخرى" className="divide-y divide-border border-y border-border">
        {DOORS.map(({ to, label }) => (
          <Link key={to} to={to} className="flex min-h-14 items-center justify-between gap-3 text-lg font-semibold text-foreground no-underline hover:text-accent-ink">
            {label}
            <ChevronOpen className="h-5 w-5" aria-hidden />
          </Link>
        ))}
      </nav>
      <Button variant="ghost" onClick={() => navigate(-1)} className="mt-4 h-12">
        ارجع إلى حيث كنت
      </Button>
    </AppShell>
  );
};

export default NotFound;
