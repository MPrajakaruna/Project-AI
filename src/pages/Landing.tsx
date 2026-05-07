import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { Button } from "@/components/ui/button";
import { useAppStore } from "@/store/useAppStore";
import {
  Bot,
  ArrowRight,
  ArrowUp,
  CheckSquare,
  Target,
  MessageSquare,
  BarChart3,
  Zap,
  Shield,
  Users,
  ChevronRight,
  Github,
  Twitter,
  Command,
} from "lucide-react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";
import {
  setPendingLandingChat,
  type LandingChatReplayPayload,
} from "@/lib/landing-chat-handoff";

/* ──────────────────────────────────────────────────────────────────────────────
   Types & helpers — generate a believable AI response from the user's prompt.
   ────────────────────────────────────────────────────────────────────────────── */

type Phase = "idle" | "submitting" | "thinking" | "complete";

type Priority = "low" | "medium" | "high" | "urgent";

type SimulatedTask = { title: string; priority: Priority; due: string };

type SimulatedResponse = {
  intro: string;
  content: string;
  tasks: SimulatedTask[];
  milestone: string;
  endLabel: string;
};

const SUGGESTIONS = [
  "Create a website project",
  "Plan a mobile app",
  "Organize team tasks",
];

function generateResponse(input: string): SimulatedResponse {
  const t = input.toLowerCase();

  if (/website|web|site|landing/.test(t)) {
    return {
      intro: "Website project",
      content: "I've created your project and added 5 starter tasks with a launch milestone.",
      tasks: [
        { title: "Wireframe the core pages", priority: "high", due: "Week 1" },
        { title: "Define the design system", priority: "medium", due: "Week 1" },
        { title: "Build the homepage", priority: "high", due: "Week 2" },
        { title: "Wire up CMS and forms", priority: "medium", due: "Week 2" },
        { title: "QA and launch", priority: "urgent", due: "Week 3" },
      ],
      milestone: "Launch",
      endLabel: "End of Week 3",
    };
  }

  if (/mobile|app|ios|android/.test(t)) {
    return {
      intro: "Mobile app project",
      content: "I've created your project and scheduled 5 tasks across a 4-week sprint plan.",
      tasks: [
        { title: "Set up project repo and CI", priority: "high", due: "Week 1" },
        { title: "Design onboarding flow", priority: "high", due: "Week 1" },
        { title: "Build authentication", priority: "high", due: "Week 2" },
        { title: "Wire up API endpoints", priority: "medium", due: "Week 3" },
        { title: "QA and beta release", priority: "urgent", due: "Week 4" },
      ],
      milestone: "Beta release",
      endLabel: "End of Week 4",
    };
  }

  if (/team|people|task|organ|sprint/.test(t)) {
    return {
      intro: "Team workspace",
      content: "Done — set up a team workspace with 4 priority tasks and a kickoff milestone.",
      tasks: [
        { title: "Create the team workspace", priority: "high", due: "Today" },
        { title: "Invite teammates and assign roles", priority: "high", due: "Today" },
        { title: "Define this week's sprint goals", priority: "medium", due: "This week" },
        { title: "Schedule weekly sync", priority: "low", due: "Next Monday" },
      ],
      milestone: "Kickoff",
      endLabel: "Friday",
    };
  }

  return {
    intro: "Project plan",
    content: "I've drafted a starter project with tasks and a milestone — review below.",
    tasks: [
      { title: "Define scope and goals", priority: "high", due: "Day 1" },
      { title: "Break work into tasks", priority: "medium", due: "Day 2" },
      { title: "Assign owners and dates", priority: "medium", due: "Day 3" },
      { title: "Review with team", priority: "low", due: "Day 5" },
    ],
    milestone: "Plan finalized",
    endLabel: "Friday",
  };
}

const PRIORITY_DOT: Record<Priority, string> = {
  low: "bg-muted-foreground/40",
  medium: "bg-primary",
  high: "bg-warning",
  urgent: "bg-destructive",
};

/* ──────────────────────────────────────────────────────────────────────────────
   Static content (kept for the marketing sections below the hero)
   ────────────────────────────────────────────────────────────────────────────── */

const fadeUp = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-50px" },
  transition: { duration: 0.45, ease: "easeOut" as const },
};

const features = [
  { icon: MessageSquare, title: "Chat-first interface", desc: "Open. Type. Done. No menus, no clicks. Just describe what you want." },
  { icon: CheckSquare, title: "Smart task graph", desc: "Tasks, dependencies, and priorities maintained automatically as your plans evolve." },
  { icon: BarChart3, title: "Live timeline", desc: "Auto-generated Gantt view that always reflects the latest state of your work." },
  { icon: Zap, title: "Zero-latency edits", desc: "Optimistic updates and keyboard-first flows keep you in the zone." },
  { icon: Shield, title: "Safe by default", desc: "Every AI action is reviewed and reversible. Nothing happens you didn't approve." },
  { icon: Users, title: "Built for teams", desc: "Shared context, roles, and assignments — without the configuration tax." },
];

const steps = [
  { num: "01", title: "Describe", desc: "Tell ProjectAI about your goals, deadlines, and team — in plain language." },
  { num: "02", title: "Approve", desc: "Review proposed tasks, milestones, and assignments. Apply the ones you like." },
  { num: "03", title: "Ship", desc: "Stay aligned with always-fresh dashboards, reminders, and timelines." },
];

const faqs = [
  { q: "Is ProjectAI free for students?", a: "Yes. The academic plan includes everything in the workspace and is free to use." },
  { q: "Does the AI act on my data without asking?", a: "No. Every AI-proposed change is shown as a reviewable action. Nothing is applied until you approve." },
  { q: "Can I use ProjectAI with my team?", a: "Yes — shared projects, members, roles, and assignments are built in from day one." },
  { q: "Where is my data stored?", a: "This demo runs entirely in your browser. The production version stores data in your workspace." },
];

/* ──────────────────────────────────────────────────────────────────────────────
   Page
   ────────────────────────────────────────────────────────────────────────────── */

export default function Landing() {
  const navigate = useNavigate();
  const isAuthenticated = useAppStore((s) => s.isAuthenticated);

  const [phase, setPhase] = useState<Phase>("idle");
  const [input, setInput] = useState("");
  const [submittedText, setSubmittedText] = useState("");
  const [response, setResponse] = useState<SimulatedResponse | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const navTimerRef = useRef<number | null>(null);
  const handedOffRef = useRef(false);

  // Soft-focus the input on first paint so the page feels alive.
  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 450);
    return () => window.clearTimeout(t);
  }, []);

  // Cleanup any pending nav timer on unmount.
  useEffect(() => {
    return () => {
      if (navTimerRef.current) window.clearTimeout(navTimerRef.current);
    };
  }, []);

  const goToApp = (text: string, r: SimulatedResponse) => {
    if (handedOffRef.current) return;
    handedOffRef.current = true;
    if (navTimerRef.current) {
      window.clearTimeout(navTimerRef.current);
      navTimerRef.current = null;
    }

    const replay: LandingChatReplayPayload["response"] = {
      content: r.content,
      tasks: r.tasks.map((t) => ({
        title: t.title,
        priority: t.priority,
        due: t.due,
      })),
    };

    if (isAuthenticated) {
      navigate("/app/chat", {
        replace: true,
        state: { initialMessage: text, response: replay },
      });
      return;
    }

    setPendingLandingChat({ initialMessage: text, response: replay });
    navigate("/auth/login", {
      replace: false,
      state: { fromLandingPreview: true },
    });
  };

  const submit = async (text?: string) => {
    const value = (text ?? input).trim();
    if (!value || phase !== "idle") return;

    setSubmittedText(value);
    setInput("");
    setPhase("submitting");

    // Show the user bubble, then switch to "thinking"
    await new Promise((r) => window.setTimeout(r, 280));
    setPhase("thinking");

    // Simulated AI processing
    await new Promise((r) => window.setTimeout(r, 950));
    const r = generateResponse(value);
    setResponse(r);
    setPhase("complete");

    // Auto-transition into the real workspace shortly after the response renders.
    navTimerRef.current = window.setTimeout(() => goToApp(value, r), 2000);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  const isDemo = phase !== "idle";
  const inputDisabled = phase === "submitting" || phase === "thinking";

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      {/* ──────────────────────────────────────────────────────────────────────
          Top nav
          ────────────────────────────────────────────────────────────────────── */}
      <motion.nav
        initial={{ y: -8, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.3 }}
        className="fixed inset-x-0 top-0 z-50 glass border-b border-border/60 shadow-sm"
      >
        <div className="container flex h-16 items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-primary shadow-md ring-1 ring-white/10 transition-transform duration-200 hover:scale-[1.03]">
              <Bot className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="font-heading text-[15px] font-semibold tracking-tight">ProjectAI</span>
          </Link>
          <div className="hidden items-center gap-7 md:flex">
            <Link to="/features" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
              Features
            </Link>
            <Link to="/pricing" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
              Pricing
            </Link>
            <Link to="/about" className="text-sm font-medium text-muted-foreground hover:text-foreground transition-colors">
              About
            </Link>
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link to="/auth/login">
              <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-foreground">
                Sign in
              </Button>
            </Link>
            <Link to="/auth/register">
              <Button size="sm" className="gap-1.5 bg-gradient-primary text-primary-foreground hover:opacity-90">
                Get started
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </div>
        </div>
      </motion.nav>

      {/* ──────────────────────────────────────────────────────────────────────
          Interactive hero
          ────────────────────────────────────────────────────────────────────── */}
      <section className="relative min-h-[calc(100vh-4rem)] pt-20 pb-24 sm:pt-24 flex items-center">
        <div className="absolute inset-0 -z-10 bg-gradient-hero" />
        <div className="absolute inset-0 -z-10 bg-dot-grid opacity-50" />
        {/* During the demo, dim the rest of the page slightly so attention stays in the hero. */}
        <motion.div
          aria-hidden
          animate={{ opacity: isDemo ? 0.45 : 0 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
          className="pointer-events-none fixed inset-0 z-[5] bg-background"
        />

        <div className="container relative">
          <div className="mx-auto max-w-6xl">
            <div className="grid gap-10 lg:grid-cols-12 lg:items-start">
              {/* Left: positioning + copy */}
              <div className="lg:col-span-5">
                {/* Live preview badge */}
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                  className="mb-6 flex justify-center lg:justify-start"
                >
                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/60 px-3 py-1 text-xs text-muted-foreground backdrop-blur">
                    <span className="relative flex h-1.5 w-1.5">
                      <span className="absolute inset-0 inline-flex rounded-full bg-success opacity-60 animate-ping" />
                      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success" />
                    </span>
                    {isAuthenticated ? (
                      <>Signed in · opening your workspace</>
                    ) : (
                      <>Live preview · sign in to save & continue</>
                    )}
                  </div>
                </motion.div>

                {/* Headline (fades out when demo starts) */}
                <AnimatePresence mode="wait">
                  {!isDemo && (
                    <motion.div
                      key="headline"
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.3, ease: "easeOut" }}
                      className="text-center lg:text-left"
                    >
                      <h1 className="font-heading text-display-lg sm:text-[3.5rem] leading-[1.05] tracking-tight">
                        Project management,
                        <br />
                        <span className="text-gradient-primary">written by your team.</span>
                      </h1>
                      <p className="mt-5 text-body-lg text-muted-foreground max-w-xl mx-auto lg:mx-0">
                        Type what you want — ProjectAI plans, schedules, and assigns it instantly.
                      </p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Right: interactive demo */}
              <div className="lg:col-span-7">
                {/* Chat input — always present, animates with layout */}
                <motion.div
                  layout
                  transition={{ duration: 0.3, ease: "easeOut" }}
                  className={cn("relative z-10", isDemo ? "mt-0" : "mt-2 lg:mt-12")}
                >
                  <div
                    className={cn(
                      "relative rounded-2xl border border-border bg-card transition-colors duration-200 shadow-sm",
                      "focus-within:border-primary/50",
                    )}
                  >
                    <textarea
                      ref={inputRef}
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={handleKeyDown}
                      placeholder="Describe your project… (e.g., Create a mobile app project with 5 tasks)"
                      rows={isDemo ? 1 : 3}
                      disabled={inputDisabled}
                      className={cn(
                        "relative w-full resize-none bg-transparent px-5 pt-5 pb-3 text-base placeholder:text-muted-foreground/70",
                        "outline-none border-0 focus:outline-none focus:ring-0 disabled:opacity-60",
                        isDemo && "py-3 text-sm",
                      )}
                    />

                    <div className="relative flex items-center justify-between gap-2 px-3 pb-4">
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 text-primary">
                          <Bot className="h-3 w-3" />
                          AI ready
                        </span>
                        <span className="hidden sm:inline-flex items-center gap-1">
                          Press
                          <kbd className="inline-flex items-center gap-0.5 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">
                            ↵
                          </kbd>
                          to send
                        </span>
                      </div>
                      <Button
                        size="icon"
                        onClick={() => submit()}
                        disabled={!input.trim() || inputDisabled}
                        className="h-9 w-9 rounded-xl"
                        title="Send"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  {/* Suggestion chips — only while idle */}
                  <AnimatePresence>
                    {!isDemo && (
                      <motion.div
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.3, delay: 0.08 }}
                        className="mt-4 flex flex-wrap items-center justify-center gap-2 lg:justify-start"
                      >
                        {SUGGESTIONS.map((s, i) => (
                          <motion.button
                            key={s}
                            initial={{ opacity: 0, y: 4 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ duration: 0.25, delay: 0.1 + i * 0.05 }}
                            onClick={() => submit(s)}
                            className="group rounded-full border border-border bg-card/60 px-3.5 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-card hover:border-border/80 transition-colors"
                          >
                            <span className="opacity-60 mr-1.5 group-hover:opacity-100 transition-opacity">+</span>
                            {s}
                          </motion.button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              </div>
            </div>

            {/* ──────────────────────────────────────────────────────────────
                Conversation — appears once a prompt has been submitted
                ────────────────────────────────────────────────────────────── */}
            <AnimatePresence>
              {isDemo && (
                <motion.div
                  key="conversation"
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, ease: "easeOut" }}
                  className="relative z-10 mt-7 space-y-4 lg:ml-auto lg:max-w-3xl"
                >
                  {/* User bubble */}
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                    className="flex justify-end"
                  >
                    <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2.5 text-sm text-primary-foreground shadow-glow">
                      {submittedText}
                    </div>
                  </motion.div>

                  {/* Thinking */}
                  <AnimatePresence>
                    {phase === "thinking" && (
                      <motion.div
                        key="thinking"
                        initial={{ opacity: 0, y: 6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.25 }}
                        className="flex items-center gap-3"
                      >
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary ring-1 ring-primary/20">
                          <Bot className="h-3.5 w-3.5" />
                        </div>
                        <div className="flex items-center gap-2.5 rounded-2xl rounded-bl-md border border-border bg-card px-3.5 py-2.5 text-sm text-muted-foreground">
                          <span>Thinking</span>
                          <span className="flex gap-1">
                            {[0, 1, 2].map((i) => (
                              <span
                                key={i}
                                className="h-1.5 w-1.5 rounded-full bg-muted-foreground animate-typing-dot"
                                style={{ animationDelay: `${i * 150}ms` }}
                              />
                            ))}
                          </span>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Response */}
                  <AnimatePresence>
                    {phase === "complete" && response && (
                      <motion.div
                        key="response"
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.3, ease: "easeOut" }}
                        className="space-y-4"
                      >
                        {/* AI bubble */}
                        <div className="flex items-start gap-3">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary ring-1 ring-primary/20">
                            <Bot className="h-3.5 w-3.5" />
                          </div>
                          <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-border bg-card px-4 py-2.5 text-sm leading-relaxed">
                            {response.content}
                          </div>
                        </div>

                        {/* Generated tasks */}
                        <div className="ml-10 space-y-1.5">
                          <div className="flex items-center justify-between mb-1">
                            <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
                              {response.intro}
                            </div>
                            <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
                              {response.tasks.length} tasks
                            </div>
                          </div>
                          {response.tasks.map((task, i) => (
                            <motion.div
                              key={i}
                              initial={{ opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: 0.25, delay: i * 0.06 }}
                              className="flex items-center gap-3 rounded-md border border-border bg-card/80 px-3 py-2 hover:bg-card transition-colors"
                            >
                              <CheckSquare className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              <span className="flex-1 text-sm font-medium truncate">{task.title}</span>
                              <span
                                className={cn("h-1.5 w-1.5 rounded-full", PRIORITY_DOT[task.priority])}
                                title={`${task.priority} priority`}
                              />
                              <span className="text-[11px] font-mono text-muted-foreground tabular-nums">
                                {task.due}
                              </span>
                            </motion.div>
                          ))}
                        </div>

                        {/* Mini timeline preview */}
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.3, delay: response.tasks.length * 0.06 + 0.05 }}
                          className="ml-10 rounded-lg border border-border bg-card/60 p-4"
                        >
                          <div className="flex items-center justify-between mb-3">
                            <div className="flex items-center gap-2">
                              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-primary/10 text-primary">
                                <Target className="h-3.5 w-3.5" />
                              </div>
                              <div className="leading-tight">
                                <div className="text-xs font-medium">{response.milestone}</div>
                                <div className="text-[10px] text-muted-foreground">
                                  Milestone · {response.endLabel}
                                </div>
                              </div>
                            </div>
                            <span className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70">
                              Timeline
                            </span>
                          </div>
                          <div className="relative h-1.5 rounded-full bg-muted overflow-hidden">
                            {response.tasks.map((_, i) => {
                              const left = (i / response.tasks.length) * 100;
                              const width = (1 / response.tasks.length) * 100 - 1.5;
                              const opacities = [0.5, 0.6, 0.7, 0.8, 0.9];
                              return (
                                <motion.div
                                  key={i}
                                  initial={{ scaleX: 0 }}
                                  animate={{ scaleX: 1 }}
                                  transition={{ duration: 0.4, delay: i * 0.06 + 0.2 }}
                                  className="absolute top-0 bottom-0 origin-left rounded-full bg-primary"
                                  style={{
                                    left: `${left}%`,
                                    width: `${width}%`,
                                    opacity: opacities[i % opacities.length],
                                  }}
                                />
                              );
                            })}
                          </div>
                          <div className="mt-2.5 flex items-center justify-between text-[10px] font-mono text-muted-foreground">
                            <span>Today</span>
                            <span>{response.endLabel}</span>
                          </div>
                        </motion.div>

                        {/* Continue CTA */}
                        <motion.div
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.3, delay: 0.4 }}
                          className="ml-10 pt-1"
                        >
                          <button
                            type="button"
                            onClick={() => goToApp(submittedText, response)}
                            className="group inline-flex items-center gap-1.5 rounded-md bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-all shadow-glow hover:translate-y-[-1px]"
                          >
                            {isAuthenticated ? (
                              <>
                                Continue in your workspace
                                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                              </>
                            ) : (
                              <>
                                Sign in to open workspace
                                <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                              </>
                            )}
                          </button>
                          <p className="mt-2 text-[11px] text-muted-foreground flex items-center gap-1.5">
                            <span className="inline-flex h-1 w-1 rounded-full bg-primary animate-pulse" />
                            {isAuthenticated
                              ? "Opening your workspace…"
                              : "We’ll carry this chat into your account after you sign in."}
                          </p>
                        </motion.div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* ──────────────────────────────────────────────────────────────────────
          Marketing sections — dimmed during the demo so attention stays in the hero
          ────────────────────────────────────────────────────────────────────── */}
      <motion.div
        animate={{
          opacity: isDemo ? 0.35 : 1,
          filter: isDemo ? "blur(2px)" : "blur(0px)",
        }}
        transition={{ duration: 0.35, ease: "easeOut" }}
        aria-hidden={isDemo}
        className={cn(isDemo && "pointer-events-none select-none")}
      >
        {/* Features */}
        <section className="py-24 border-t border-border">
          <div className="container">
            <motion.div {...fadeUp} className="max-w-2xl">
              <div className="text-xs font-medium uppercase tracking-[0.14em] text-primary mb-3">Features</div>
              <h2 className="font-heading text-display tracking-tight">
                Built for teams that want less software, not more.
              </h2>
            </motion.div>

            <div className="mt-14 grid gap-px bg-border border border-border rounded-xl overflow-hidden lg:grid-cols-3">
              {features.map((f) => (
                <motion.div
                  key={f.title}
                  {...fadeUp}
                  className="bg-card p-7 hover:bg-card/80 transition-colors"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary/10 text-primary mb-5">
                    <f.icon className="h-4 w-4" />
                  </div>
                  <h3 className="text-base font-semibold mb-1.5">{f.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* How it works */}
        <section className="py-24 border-t border-border">
          <div className="container">
            <motion.div {...fadeUp} className="max-w-2xl mb-14">
              <div className="text-xs font-medium uppercase tracking-[0.14em] text-primary mb-3">How it works</div>
              <h2 className="font-heading text-display tracking-tight">Three steps. That's it.</h2>
            </motion.div>

            <div className="grid gap-8 md:grid-cols-3">
              {steps.map((s) => (
                <motion.div key={s.num} {...fadeUp} className="border-l border-border pl-5">
                  <div className="font-mono text-xs text-muted-foreground mb-3">{s.num}</div>
                  <h3 className="font-heading text-heading-sm mb-1.5">{s.title}</h3>
                  <p className="text-sm text-muted-foreground leading-relaxed">{s.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section className="py-24 border-t border-border">
          <div className="container max-w-3xl">
            <motion.div {...fadeUp} className="mb-10">
              <div className="text-xs font-medium uppercase tracking-[0.14em] text-primary mb-3">FAQ</div>
              <h2 className="font-heading text-display tracking-tight">Questions, answered.</h2>
            </motion.div>
            <Accordion type="single" collapsible className="space-y-2">
              {faqs.map((f, i) => (
                <AccordionItem
                  key={i}
                  value={`faq-${i}`}
                  className="rounded-lg border border-border bg-card px-5 data-[state=open]:bg-card/80"
                >
                  <AccordionTrigger className="text-sm font-medium hover:no-underline py-4">
                    {f.q}
                  </AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground pb-4 leading-relaxed">
                    {f.a}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </div>
        </section>

        {/* CTA */}
        <section className="py-24 border-t border-border">
          <div className="container">
            <motion.div {...fadeUp} className="rounded-2xl border border-border bg-card p-10 lg:p-14 text-center relative overflow-hidden">
              <div className="absolute inset-0 -z-10 bg-gradient-hero opacity-70" />
              <h2 className="font-heading text-display tracking-tight max-w-xl mx-auto">
                Ship more, configure less.
              </h2>
              <p className="mt-3 text-body text-muted-foreground max-w-lg mx-auto">
                Start using ProjectAI in seconds. Free for academic teams.
              </p>
              <div className="mt-7 flex items-center justify-center gap-3">
                <Link to="/auth/register">
                  <Button size="lg" className="h-11 px-6 gap-1.5">
                    Get started free
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/features">
                  <Button variant="outline" size="lg" className="h-11 px-6 gap-1.5">
                    Learn more
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </Link>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Footer */}
        <footer className="border-t border-border py-10">
          <div className="container flex flex-col items-center justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-2">
              <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-primary">
                <Bot className="h-3 w-3 text-primary-foreground" />
              </div>
              <span className="font-heading text-sm font-semibold">ProjectAI</span>
              <span className="text-xs text-muted-foreground">© 2026</span>
            </div>
            <div className="flex items-center gap-5 text-xs text-muted-foreground">
              <Link to="/privacy" className="hover:text-foreground transition-colors">Privacy</Link>
              <Link to="/terms" className="hover:text-foreground transition-colors">Terms</Link>
              <Link to="/contact" className="hover:text-foreground transition-colors">Contact</Link>
              <a href="#" className="hover:text-foreground transition-colors" aria-label="GitHub"><Github className="h-3.5 w-3.5" /></a>
              <a href="#" className="hover:text-foreground transition-colors" aria-label="Twitter"><Twitter className="h-3.5 w-3.5" /></a>
              <span className="hidden sm:inline-flex items-center gap-1 font-mono">
                <Command className="h-3 w-3" /> K
              </span>
            </div>
          </div>
        </footer>
      </motion.div>
    </div>
  );
}
