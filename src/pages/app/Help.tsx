import { CheckCircle2, MessageSquare, BookOpen, Sparkles } from "lucide-react";

const checklist = [
  { label: "Create your first project", done: true },
  { label: "Add tasks via AI Chat", done: false },
  { label: "Generate a Gantt chart", done: false },
  { label: "Review your dashboard", done: true },
  { label: "Invite a teammate", done: false },
];

const commands = [
  { cmd: "Create task: [title]", desc: "Creates a new task in the selected project." },
  { cmd: "Create milestone: [title]", desc: "Adds a milestone with a due date." },
  { cmd: "Show progress", desc: "Displays completion stats across projects." },
  { cmd: "Generate gantt", desc: "Creates a visual Gantt for the current project." },
  { cmd: "What tasks are due this week?", desc: "Lists upcoming deadlines." },
  { cmd: "Update task [name] to done", desc: "Changes a task's status." },
];

export default function Help() {
  return (
    <div className="px-6 lg:px-8 py-8 max-w-[920px] mx-auto space-y-10">
      <div>
        <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2">Help</p>
        <h1 className="font-heading text-heading-lg">Get the most out of ProjectAI</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Quick start, chat commands, and tips to move faster.
        </p>
      </div>

      <section className="rounded-lg border border-border bg-card">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 text-success" />
          <h2 className="text-sm font-semibold">Getting started</h2>
        </div>
        <ul className="divide-y divide-border">
          {checklist.map((item, i) => (
            <li key={i} className="px-5 py-3 flex items-center gap-3">
              <div
                className={`h-4 w-4 rounded-full border flex items-center justify-center ${
                  item.done ? "border-success bg-success/15" : "border-border"
                }`}
              >
                {item.done && <CheckCircle2 className="h-2.5 w-2.5 text-success" />}
              </div>
              <span
                className={`text-sm ${
                  item.done ? "line-through text-muted-foreground" : "text-foreground"
                }`}
              >
                {item.label}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-border bg-card">
        <div className="px-5 py-4 border-b border-border flex items-center gap-2.5">
          <MessageSquare className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Chat commands</h2>
        </div>
        <ul className="divide-y divide-border">
          {commands.map((item, i) => (
            <li key={i} className="px-5 py-3.5 grid gap-3 sm:grid-cols-[260px_1fr]">
              <code className="font-mono text-[12px] text-primary bg-primary/10 ring-1 ring-inset ring-primary/20 px-2 py-1 rounded-md w-fit">
                {item.cmd}
              </code>
              <span className="text-sm text-muted-foreground leading-relaxed">{item.desc}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <BookOpen className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold">Quick guide</h2>
        </div>
        <p className="text-sm text-muted-foreground leading-relaxed">
          ProjectAI uses natural language to plan, schedule, and track work. Type what you want in chat —
          ProjectAI proposes structured actions you can review and apply.
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          <span className="text-foreground font-medium">Tip · </span>
          Pick a project from the chat header so commands have context.
        </p>
        <p className="text-sm text-muted-foreground leading-relaxed">
          <span className="text-foreground font-medium">Tip · </span>
          Press
          <kbd className="mx-1.5 inline-flex items-center gap-0.5 rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px]">
            ⌘ K
          </kbd>
          anywhere to jump straight to chat.
        </p>
        <div className="pt-2 flex items-center gap-2 text-[12px] text-muted-foreground">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          Every AI action is reversible until you apply it.
        </div>
      </section>
    </div>
  );
}
