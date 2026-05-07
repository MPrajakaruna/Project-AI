import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 — non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background px-6 overflow-hidden">
      <div className="absolute inset-0 -z-10 bg-gradient-hero" />
      <div className="absolute inset-0 -z-10 bg-dot-grid opacity-50" />
      <div className="text-center max-w-md">
        <div className="mx-auto mb-6 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Sparkles className="h-5 w-5" />
        </div>
        <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground mb-3">
          Error 404
        </p>
        <h1 className="font-heading text-display tracking-tight mb-2">Page not found</h1>
        <p className="text-sm text-muted-foreground mb-7">
          The page <span className="font-mono text-foreground">{location.pathname}</span> doesn't exist —
          it may have been moved or never existed.
        </p>
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted/40 transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to home
        </Link>
      </div>
    </div>
  );
};

export default NotFound;
