import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Bot, ArrowRight, ArrowLeft, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  clearPendingLandingChat,
  consumePendingLandingChat,
  hasPendingLandingChat,
} from "@/lib/landing-chat-handoff";
import { signInWithProfile } from "@/lib/auth-profiles";

export default function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const login = useAppStore((s) => s.login);
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();

  const fromLandingPreview = Boolean(
    (location.state as { fromLandingPreview?: boolean } | null)?.fromLandingPreview,
  );

  useEffect(() => {
    if (!fromLandingPreview) {
      clearPendingLandingChat();
    }
  }, [fromLandingPreview, location.pathname]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) {
      toast({ title: "Please fill in all fields", variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const session = await signInWithProfile(email, password);
      if (!session.ok) {
        toast({
          title: "Sign in failed",
          description: session.message,
          variant: "destructive",
        });
        return;
      }
      login(session.email, password, {
        userId: session.userId,
        name: session.name,
        organization: session.organization,
      });
    } finally {
      setLoading(false);
    }
    const pending = consumePendingLandingChat();
    if (pending) {
      toast({ title: "Welcome back", description: "Opening your workspace chat." });
      navigate("/app/chat", {
        replace: true,
        state: { initialMessage: pending.initialMessage, response: pending.response },
      });
      return;
    }
    toast({ title: "Welcome back" });
    navigate("/app", { replace: true });
  };

  const showLandingHandoff = fromLandingPreview && hasPendingLandingChat();

  return (
    <div className="min-h-screen flex bg-background">
      {/* Brand panel */}
      <div className="relative hidden lg:flex lg:w-[44%] flex-col justify-between overflow-hidden border-r border-border bg-sidebar px-12 py-12">
        <div className="absolute inset-0 -z-10 bg-gradient-hero" />
        <div className="absolute inset-0 -z-10 bg-dot-grid opacity-40" />
        <div className="absolute inset-x-0 top-0 -z-10 h-40 bg-gradient-to-b from-background/30 to-transparent" />

        <Link to="/" className="flex items-center gap-2.5 text-foreground">
          <div className="flex h-9 w-9 items-center justify-center rounded-2xl bg-gradient-primary shadow-lg ring-1 ring-white/10">
            <Bot className="h-4 w-4 text-primary-foreground" />
          </div>
          <div className="leading-tight">
            <div className="font-heading text-sm font-semibold tracking-tight">ProjectAI</div>
            <div className="text-[11px] text-muted-foreground">AI project workspace</div>
          </div>
        </Link>

        <div className="space-y-8">
          <div className="space-y-4">
            <h2 className="font-heading text-[28px] leading-[1.15] tracking-tight max-w-md">
              Welcome back.
              <br />
              <span className="text-gradient">Continue your momentum.</span>
            </h2>
            <p className="text-sm text-muted-foreground max-w-md">
              Pick up where you left off — tasks, milestones, and chat-driven planning stay in sync across your workspace.
            </p>
          </div>

          <div className="max-w-md rounded-2xl border border-border/60 bg-background/35 p-4 backdrop-blur-sm">
            <div className="text-xs font-medium text-muted-foreground mb-3">Recent highlights</div>
            <div className="space-y-2">
              {[
                "3 actions pending review",
                "2 tasks due this week",
                "1 milestone scheduled",
              ].map((t) => (
                <div key={t} className="flex items-center gap-2 rounded-xl border border-border/60 bg-card/70 px-3 py-2 text-xs text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-primary" />
                  <span>{t}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">© 2026 ProjectAI · All rights reserved.</p>
      </div>

      {/* Form */}
      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="w-full max-w-md"
        >
          <div className="mb-6 flex items-center justify-end">
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="h-3 w-3" /> Back to home
            </Link>
          </div>

          <h1 className="font-heading text-heading-lg mb-1.5">Sign in</h1>
          <p className="text-sm text-muted-foreground mb-5">
            {showLandingHandoff
              ? "Sign in to open your workspace and continue the chat you started on the homepage."
              : "Welcome back. Pick up where you left off."}
          </p>

          {showLandingHandoff && (
            <div className="mb-6 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Preview chat queued.</span> After you sign in, we’ll open it in
              your workspace with the same message and AI reply.
            </div>
          )}

          <Button variant="outline" className="w-full mb-5 h-11 gap-2" type="button">
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
              <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </Button>

          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border/70" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-background px-3 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                or
              </span>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-medium">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password" className="text-xs font-medium">Password</Label>
                <Link to="/auth/forgot-password" className="text-[11px] text-muted-foreground hover:text-foreground transition-colors">
                  Forgot?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
            </div>
            <div className="flex items-center gap-2 pt-1">
              <Checkbox id="remember" />
              <Label htmlFor="remember" className="text-[11px] text-muted-foreground font-normal cursor-pointer">
                Keep me signed in
              </Label>
            </div>
            <Button type="submit" className="w-full h-11 gap-1.5 bg-gradient-primary text-primary-foreground hover:opacity-90" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
              {!loading && <ArrowRight className="h-3.5 w-3.5" />}
            </Button>
          </form>

          <p className="mt-7 text-center text-xs text-muted-foreground">
            Don't have an account?{" "}
            <Link to="/auth/register" state={location.state} className="text-foreground font-medium hover:underline underline-offset-4">
              Create one
            </Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
