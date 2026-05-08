import { useState, useRef, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sparkles,
  CheckSquare,
  Target,
  BarChart3,
  Users,
  ListTodo,
  PanelRightOpen,
  PanelRightClose,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { runAssistantChatTurn, toChatToolTrace, type ChatHistoryTurn } from "@/lib/ai-chat-service";
import { isSupabaseConfigured } from "@/lib/supabase";
import { fetchEmployeesByProfileId, fetchProjectsByProfileId } from "@/lib/project-detail-db";
import { mergeProjectPoolsForNextRef } from "@/lib/peek-next-project-id";
import {
  ChatActionProposalRow,
  ChatMessageRow,
  ChatTypingIndicator,
} from "@/components/chat/ChatThreadBlocks";
import { ChatComposerPill } from "@/components/chat/ChatComposerPill";

const QUICK_PROMPTS = [
  { label: "Plan a 2-week sprint", icon: ListTodo },
  { label: "Show project progress", icon: BarChart3 },
  { label: "Suggest milestones", icon: Target },
  { label: "Reassign blocked tasks", icon: Users },
  { label: "Generate a Gantt", icon: Sparkles },
  { label: "Summarize this week", icon: CheckSquare },
];

export default function Chat() {
  const {
    chatMessages,
    addChatMessage,
    applyChatAction,
    projects,
    tasks,
    selectedProjectId,
    setSelectedProject,
    getUserById,
    addProject,
    user,
    chatPendingAiAction,
    setChatPendingAiAction,
  } = useAppStore();
  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [contextOpen, setContextOpen] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const replayedRef = useRef(false);
  const location = useLocation();
  const { toast } = useToast();

  const projectMessages = chatMessages.filter(
    (m) => !selectedProjectId || m.projectId === selectedProjectId,
  );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [projectMessages.length, isTyping]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Replay an inbound conversation passed from the marketing landing page.
  // Runs once on mount so refreshing the page doesn't re-add the messages.
  useEffect(() => {
    const state = location.state as
      | {
          initialMessage?: string;
          response?: {
            content: string;
            tasks: { title: string; priority: "low" | "medium" | "high" | "urgent"; due: string }[];
          };
        }
      | null;

    if (!state?.initialMessage || replayedRef.current) return;
    replayedRef.current = true;

    const store = useAppStore.getState();
    let projectId = store.selectedProjectId;
    if (!projectId) {
      const title = state.initialMessage.trim().slice(0, 80) || "Imported conversation";
      projectId = store.addProject(
        {
          name: title,
          description: "Started from the landing page",
          status: "active",
          startDate: new Date().toISOString().split("T")[0],
          endDate: "",
          ownerId: store.user?.id || "local",
          memberIds: store.user?.id ? [store.user.id] : [],
        },
        { existingProjectsForNextRef: store.projects },
      );
      store.setSelectedProject(projectId);
    }

    store.addChatMessage({
      projectId,
      role: "user",
      content: state.initialMessage,
      createdAt: new Date().toISOString(),
    });

    if (state.response) {
      setIsTyping(true);
      const r = state.response;
      const ts = Date.now();
      const today = new Date();

      window.setTimeout(() => {
        store.addChatMessage({
          projectId,
          role: "assistant",
          content: r.content,
          actions: r.tasks.map((t, i) => ({
            id: `init-${ts}-${i}`,
            type: "CREATE_TASK",
            payload: {
              title: t.title,
              priority: t.priority,
              dueDate: new Date(today.getTime() + (i + 1) * 7 * 86400000)
                .toISOString()
                .split("T")[0],
            },
          })),
          createdAt: new Date().toISOString(),
        });
        setIsTyping(false);

        // Clear the navigation state so we don't replay on refresh.
        window.history.replaceState({}, document.title);
      }, 600);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendMessage = async (text: string) => {
    if (!text.trim() || isTyping) return;
    const trimmed = text.trim();

    let projectId = selectedProjectId;
    if (!projectId) {
      const store = useAppStore.getState();
      projectId = store.addProject(
        {
          name: "Chat",
          description: "AI Assistant thread",
          status: "active",
          startDate: new Date().toISOString().split("T")[0],
          endDate: "",
          ownerId: store.user?.id || "local",
          memberIds: store.user?.id ? [store.user.id] : [],
        },
        { existingProjectsForNextRef: store.projects },
      );
      setSelectedProject(projectId);
    }

    addChatMessage({
      projectId,
      role: "user",
      content: trimmed,
      createdAt: new Date().toISOString(),
    });
    setInput("");
    setIsTyping(true);

    await new Promise((r) => setTimeout(r, 300));

    let projectsForExec = useAppStore.getState().projects;
    let employeeList = useAppStore.getState().employees;
    if (isSupabaseConfigured && user?.id) {
      const [rp, re] = await Promise.all([
        fetchProjectsByProfileId(user.id),
        fetchEmployeesByProfileId(user.id),
      ]);
      projectsForExec = mergeProjectPoolsForNextRef(projectsForExec, rp);
      if (re.length > 0) employeeList = re;
    }

    const conversationHistory: ChatHistoryTurn[] = useAppStore
      .getState()
      .chatMessages.filter(
        (m) => m.projectId === projectId && (m.role === "user" || m.role === "assistant"),
      )
      .slice(-24)
      .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

    const pendingMeta =
      chatPendingAiAction?.threadId === projectId ? chatPendingAiAction : null;
    const pendingForMerge = pendingMeta?.data ?? null;

    const turn = await runAssistantChatTurn({
      userMessage: trimmed,
      todayIsoDate: new Date().toISOString().split("T")[0],
      projects: projectsForExec,
      employees: employeeList,
      currentUser: {
        id: user?.id || "local",
        name: user?.name || "User",
        email: user?.email || "",
        organizationName: user?.organization?.name,
      },
      pendingExtraction: pendingForMerge,
      pendingFieldPromptCounts: pendingMeta?.fieldPromptCounts,
      conversationHistory,
      dbMode: isSupabaseConfigured && Boolean(user?.id),
      userId: user?.id || "u1",
      composerAttachment: null,
      composerAttachments: null,
    });

    if (turn.missingFields.length > 0) {
      setChatPendingAiAction({
        threadId: projectId,
        data: turn.merged,
        fieldPromptCounts: turn.nextFieldPromptCounts,
      });
    } else {
      setChatPendingAiAction(null);
    }

    addChatMessage({
      projectId,
      role: "assistant",
      content: turn.assistantMessage,
      toolTrace: toChatToolTrace(turn.toolExecution),
      createdAt: new Date().toISOString(),
    });
    setIsTyping(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content);
    toast({ title: "Copied to clipboard" });
  };

  const handleApply = (messageId: string, actionId: string) => {
    applyChatAction(messageId, actionId);
    toast({ title: "Action applied" });
  };

  const selectedProject = projects.find((p) => p.id === selectedProjectId);
  const projectTasks = tasks
    .filter((t) => t.projectId === selectedProjectId && t.status !== "done")
    .slice(0, 5);

  const allActions = projectMessages.flatMap((m) =>
    (m.actions || []).map((a) => ({ ...a, messageId: m.id })),
  );
  const pendingActions = allActions.filter((a) => !a.applied);

  return (
    <div className="flex h-full bg-background">
      {/* Main column */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Toolbar */}
        <div className="flex items-center gap-3 border-b border-border/60 px-5 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg ring-1 ring-border/50 bg-muted/20 text-muted-foreground">
              <Sparkles className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold leading-tight tracking-tight text-foreground">
                Assistant
              </div>
              <div className="text-[11px] text-muted-foreground leading-tight">
                Plan tasks and milestones in plain language.
              </div>
            </div>
          </div>
          <div className="flex-1" />
          <Select value={selectedProjectId || ""} onValueChange={setSelectedProject}>
            <SelectTrigger className="h-8 w-56 text-xs">
              <SelectValue placeholder="Select project context" />
            </SelectTrigger>
            <SelectContent>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 hidden lg:inline-flex"
            onClick={() => setContextOpen(!contextOpen)}
            title={contextOpen ? "Hide context" : "Show context"}
          >
            {contextOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </Button>
        </div>

        {/* Messages */}
        <ScrollArea className="flex-1">
          <div className="mx-auto w-full max-w-[42rem] px-5 py-10 space-y-8">
            {projectMessages.length === 0 && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3 }}
                className="text-center pt-10"
              >
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl ring-1 ring-border/50 bg-muted/20 text-muted-foreground mb-5">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="font-heading text-heading mb-1.5 tracking-tight">How can I help?</h2>
                <p className="text-sm text-muted-foreground max-w-md mx-auto leading-relaxed">
                  Describe what you want to plan or change. Proposed actions appear below each reply for you to apply.
                </p>
                <div className="mt-8 grid gap-2 sm:grid-cols-2 max-w-lg mx-auto">
                  {QUICK_PROMPTS.slice(0, 4).map((p) => (
                    <button
                      key={p.label}
                      onClick={() => sendMessage(p.label)}
                      className="group flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ring-1 ring-inset ring-border/50 bg-background/60 hover:bg-muted/20"
                    >
                      <p.icon className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
                      <span className="truncate">{p.label}</span>
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            <AnimatePresence initial={false}>
              {projectMessages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22, ease: [0.25, 0.46, 0.45, 0.94] }}
                >
                  <ChatMessageRow
                    msg={msg}
                    onCopy={copyMessage}
                    onApply={handleApply}
                  />
                </motion.div>
              ))}
            </AnimatePresence>

            {isTyping && <ChatTypingIndicator />}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>

        {/* Suggestion chips */}
        {projectMessages.length > 0 && (
          <div className="border-t border-border/60">
            <div className="mx-auto max-w-[42rem] px-5 py-2.5 flex gap-2 overflow-x-auto scrollbar-hide">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p.label}
                  onClick={() => sendMessage(p.label)}
                  disabled={isTyping}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] text-muted-foreground transition-colors ring-1 ring-inset ring-border/40 bg-background/50 hover:bg-muted/25 hover:text-foreground disabled:opacity-50"
                >
                  <p.icon className="h-3 w-3" />
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-border/50 bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
          <div className="mx-auto max-w-[42rem] px-4 py-3 sm:px-5 sm:py-4">
            <ChatComposerPill
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onSend={() => sendMessage(input)}
              placeholder="Ask anything"
              disabled={isTyping}
              sendDisabled={!input.trim() || isTyping}
              footer={
                <p className="pt-1 text-center text-[11px] text-muted-foreground">
                  Enter to send · Shift + Enter for a new line
                </p>
              }
            />
          </div>
        </div>
      </div>

      {/* Context panel */}
      <AnimatePresence>
        {contextOpen && (
          <motion.aside
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 320, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="hidden lg:block border-l border-border bg-secondary overflow-hidden"
          >
            <div className="w-[320px] h-full overflow-y-auto p-5 space-y-6">
              <div>
                <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70 mb-2">
                  Context
                </div>
                {selectedProject ? (
                  <div className="rounded-lg border border-border bg-card p-3.5">
                    <p className="text-sm font-semibold mb-2 truncate">{selectedProject.name}</p>
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground mb-1">
                      <span>Progress</span>
                      <span className="font-mono">{selectedProject.progress}%</span>
                    </div>
                    <div className="h-1 rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full bg-primary"
                        style={{ width: `${selectedProject.progress}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No project selected.</p>
                )}
              </div>

              {pendingActions.length > 0 && (
                <div>
                  <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70 mb-2">
                    Pending actions ({pendingActions.length})
                  </div>
                  <div className="space-y-1.5">
                    {pendingActions.map((a) => (
                      <ChatActionProposalRow
                        key={a.id}
                        action={a}
                        messageId={a.messageId}
                        onApply={handleApply}
                      />
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground/70 mb-2">
                  Due soon
                </div>
                {projectTasks.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No pending tasks.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {projectTasks.map((t) => {
                      const a = t.assigneeId ? getUserById(t.assigneeId) : null;
                      return (
                        <li
                          key={t.id}
                          className="rounded-md border border-border bg-card/60 px-2.5 py-2"
                        >
                          <p className="text-[13px] font-medium truncate">{t.title}</p>
                          <div className="mt-0.5 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span className="font-mono">{t.dueDate || "—"}</span>
                            {a && <span>{a.name.split(" ")[0]}</span>}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
