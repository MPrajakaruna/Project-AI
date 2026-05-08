import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { HomeConversationSidebar } from "./HomeConversationSidebar";
import {
  Plus,
  Sparkles,
  X,
  CheckSquare,
  Target,
  Users,
  BarChart3,
  ListTodo,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  MessageSquarePlus,
  LayoutDashboard,
  FolderKanban,
  Wallet,
  Bot,
  Settings as SettingsIcon,
  HelpCircle,
  LogOut,
  FileText,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { mergeProjectPoolsForNextRef } from "@/lib/peek-next-project-id";
import { fetchEmployeesByProfileId, fetchProjectsByProfileId } from "@/lib/project-detail-db";
import { isSupabaseConfigured } from "@/lib/supabase";
import { hasOpenAiApiKey } from "@/lib/ai-command-parser";
import { runAssistantChatTurn, toChatToolTrace, type ChatHistoryTurn } from "@/lib/ai-chat-service";
import { readFileAsDataUrl } from "@/lib/read-file-data-url";
import { CHAT_DRAFT_PROJECT_NAME } from "@/lib/chat-action-executor";
import {
  createChatConversation,
  deleteChatConversation,
  insertChatMessage,
  listChatConversations,
  listChatMessages,
  updateChatConversationTitle,
  updateChatMessageActions,
  type DbChatConversationSummary,
} from "@/lib/chat-conversations-db";
import {
  ChatMessageRow,
  ChatTypingIndicator,
} from "@/components/chat/ChatThreadBlocks";
import { ChatComposerPill } from "@/components/chat/ChatComposerPill";
import type { ChatAction, ChatMessage, ChatToolTrace, Employee, Project } from "@/types";

/* ──────────────────────────────────────────────────────────────────────────────
   Types & constants
   ────────────────────────────────────────────────────────────────────────────── */

const PROMPT_SUGGESTIONS: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  subtitle: string;
  prompt: string;
}[] = [
  {
    icon: ListTodo,
    title: "Plan a sprint",
    subtitle: "Break down a 2-week plan with tasks and owners",
    prompt: "Plan a 2-week sprint for my project with 5 tasks and assignees.",
  },
  {
    icon: BarChart3,
    title: "Project health",
    subtitle: "A quick status across my active projects",
    prompt: "Summarize progress across all my active projects.",
  },
  {
    icon: Target,
    title: "Set milestones",
    subtitle: "Propose key dates and deliverables",
    prompt: "Suggest 3 milestones for my upcoming release.",
  },
  {
    icon: Users,
    title: "Resolve blockers",
    subtitle: "Re-route blocked tasks to teammates",
    prompt: "Find blocked tasks and suggest reassignments.",
  },
];

const QUICK_FOLLOWUPS = [
  "Show progress",
  "Suggest milestones",
  "Reassign blocked tasks",
  "Summarize this week",
  "Generate a Gantt",
];

/** When intent is conversational but no API key is configured. */
const NO_OPENAI_ASSISTANT_FALLBACK =
  "Add VITE_OPENAI_API_KEY to your .env file and restart the dev server to get workspace-aware answers.";

/** When the user sends a message with AI mode disabled in the composer. */
const AI_OFF_FALLBACK =
  "Turn on AI in the composer to parse commands and get model replies. General questions need an OpenAI key to use your project and team data.";

/* ──────────────────────────────────────────────────────────────────────────────
   Helpers
   ────────────────────────────────────────────────────────────────────────────── */

function getGreeting(name?: string): { greet: string; first: string } {
  const hour = new Date().getHours();
  const first = name?.split(" ")[0] || "there";
  if (hour < 5) return { greet: "Up late", first };
  if (hour < 12) return { greet: "Good morning", first };
  if (hour < 17) return { greet: "Good afternoon", first };
  if (hour < 21) return { greet: "Good evening", first };
  return { greet: "Good night", first };
}

function deriveProjectName(input: string): string {
  const cleaned = input.trim().replace(/[.!?]+$/, "");
  const words = cleaned.split(/\s+/).slice(0, 6).join(" ");
  if (!words) return "New chat";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/* ──────────────────────────────────────────────────────────────────────────────
   Subcomponents
   ────────────────────────────────────────────────────────────────────────────── */

function isComposerImageFile(file: File): boolean {
  return file.type.startsWith("image/");
}

function ComposerAttachmentTile({ file, onRemove }: { file: File; onRemove: () => void }) {
  const isImage = isComposerImageFile(file);
  const objectUrl = useMemo(() => (isImage ? URL.createObjectURL(file) : null), [file, isImage]);

  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [objectUrl]);

  return (
    <div className="relative flex w-[4.75rem] flex-col gap-1">
      <button
        type="button"
        className="absolute -right-1 -top-1 z-10 flex h-6 w-6 items-center justify-center rounded-full border border-white/15 bg-zinc-950/90 text-zinc-400 shadow-sm backdrop-blur-sm transition-colors hover:bg-zinc-900 hover:text-white"
        onClick={onRemove}
        title="Remove attachment"
      >
        <X className="h-3 w-3" strokeWidth={2.5} />
      </button>
      {isImage && objectUrl ? (
        <div className="overflow-hidden rounded-lg border border-white/12 bg-zinc-900/50 shadow-inner">
          <img
            src={objectUrl}
            alt={file.name}
            className="aspect-square h-16 w-full object-cover sm:h-[4.5rem]"
          />
        </div>
      ) : (
        <div className="flex aspect-square h-16 w-full items-center justify-center rounded-lg border border-white/12 bg-zinc-900/70 sm:h-[4.5rem]">
          <FileText className="h-7 w-7 text-zinc-500" strokeWidth={1.35} />
        </div>
      )}
      <span className="line-clamp-2 w-full text-center text-[10px] leading-tight text-zinc-400" title={file.name}>
        {file.name}
      </span>
    </div>
  );
}

function HomeProfileMenu() {
  const navigate = useNavigate();
  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);
  const [open, setOpen] = useState(false);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (leaveTimer.current) clearTimeout(leaveTimer.current);
    };
  }, []);

  const cancelClose = () => {
    if (leaveTimer.current) {
      clearTimeout(leaveTimer.current);
      leaveTimer.current = null;
    }
  };

  const openNow = () => {
    cancelClose();
    setOpen(true);
  };

  const closeSoon = () => {
    cancelClose();
    leaveTimer.current = setTimeout(() => setOpen(false), 120);
  };

  const imageSrc = user?.avatarUrl || user?.organization?.logoUrl || undefined;
  const initials =
    user?.name
      ?.split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  return (
    <div className="shrink-0" onMouseEnter={openNow} onMouseLeave={closeSoon}>
      <DropdownMenu open={open} onOpenChange={setOpen} modal={false}>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className={cn(
              "relative shrink-0 rounded-full outline-none ring-offset-background transition-opacity",
              "hover:opacity-90",
              "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
            )}
            aria-label="Account menu"
          >
            <Avatar className="h-8 w-8 border border-border/80 shadow-sm">
              {imageSrc ? <AvatarImage src={imageSrc} alt="" className="object-cover" /> : null}
              <AvatarFallback className="text-[11px] font-semibold">{initials}</AvatarFallback>
            </Avatar>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          side="bottom"
          sideOffset={6}
          className="w-[min(calc(100vw-1rem),14rem)]"
          onCloseAutoFocus={(e) => e.preventDefault()}
          onMouseEnter={openNow}
          onMouseLeave={closeSoon}
        >
          <DropdownMenuLabel className="truncate font-normal">
            <span className="block truncate text-sm font-medium">{user?.name ?? "Account"}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">{user?.email}</span>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="cursor-pointer"
            onClick={() => {
              setOpen(false);
              navigate("/app/dashboard");
            }}
          >
            <LayoutDashboard className="mr-2 h-4 w-4 shrink-0" />
            Dashboard
          </DropdownMenuItem>
          <DropdownMenuItem
            className="cursor-pointer"
            onClick={() => {
              setOpen(false);
              navigate("/app/settings");
            }}
          >
            <SettingsIcon className="mr-2 h-4 w-4 shrink-0" />
            Settings
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
            onClick={() => {
              setOpen(false);
              logout();
              navigate("/auth/login", { replace: true });
            }}
          >
            <LogOut className="mr-2 h-4 w-4 shrink-0" />
            Log out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/* ──────────────────────────────────────────────────────────────────────────────
   Page
   ────────────────────────────────────────────────────────────────────────────── */

export default function Home() {
  const {
    chatMessages,
    addChatMessage,
    applyChatAction,
    applyChatActionForMessage,
    projects,
    addProject,
    selectedProjectId,
    selectedChatConversationId,
    setSelectedProject,
    setSelectedChatConversationId,
    user,
    chatPendingAiAction,
    setChatPendingAiAction,
    reassignChatMessagesProjectId,
    deleteProject,
  } = useAppStore();

  const [input, setInput] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [composerFiles, setComposerFiles] = useState<File[]>([]);
  const [conversationsOpen, setConversationsOpen] = useState(true);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [dbMessages, setDbMessages] = useState<ChatMessage[]>([]);
  const [dbConvos, setDbConvos] = useState<DbChatConversationSummary[]>([]);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const replayedRef = useRef(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();

  /* ────────────── Derived data ────────────── */

  const chatDbMode = Boolean(isSupabaseConfigured && user?.id);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId],
  );

  const messages = useMemo(() => {
    if (chatDbMode && selectedChatConversationId) return dbMessages;
    return selectedProjectId ? chatMessages.filter((m) => m.projectId === selectedProjectId) : [];
  }, [chatDbMode, selectedChatConversationId, dbMessages, selectedProjectId, chatMessages]);

  const showWelcome = chatDbMode ? !selectedChatConversationId : !selectedProjectId || messages.length === 0;

  const activeConvoTitle = useMemo(() => {
    if (!chatDbMode || !selectedChatConversationId) return null;
    return dbConvos.find((c) => c.id === selectedChatConversationId)?.title ?? "Chat";
  }, [chatDbMode, selectedChatConversationId, dbConvos]);

  const defaultTaskProjectId = useMemo(() => projects[0]?.id ?? "", [projects]);

  const refreshDbConvos = useCallback(async () => {
    if (!chatDbMode || !user?.id) return;
    const rows = await listChatConversations(user.id);
    setDbConvos(rows);
  }, [chatDbMode, user?.id]);

  useEffect(() => {
    if (!chatDbMode || !user?.id) return;
    void refreshDbConvos();
  }, [chatDbMode, user?.id, refreshDbConvos]);

  useEffect(() => {
    if (!chatDbMode || !selectedChatConversationId) {
      setDbMessages([]);
      return;
    }
    let cancelled = false;
    void listChatMessages(selectedChatConversationId).then((rows) => {
      if (!cancelled) setDbMessages(rows);
    });
    return () => {
      cancelled = true;
    };
  }, [chatDbMode, selectedChatConversationId]);
  const greeting = getGreeting(user?.name);

  /* ────────────── Effects ────────────── */

  useEffect(() => {
    const t = window.setTimeout(() => inputRef.current?.focus(), 200);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, isTyping, selectedProjectId, selectedChatConversationId]);

  // Replay an inbound conversation passed from the marketing landing page.
  // Runs once on mount so refreshing doesn't re-add messages.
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
    if (isSupabaseConfigured && user?.id) {
      replayedRef.current = true;
      return;
    }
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
              dueDate: new Date(today.getTime() + (i + 1) * 7 * 86_400_000)
                .toISOString()
                .split("T")[0],
            },
          })),
          createdAt: new Date().toISOString(),
        });
        setIsTyping(false);
        window.history.replaceState({}, document.title);
      }, 600);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* ────────────── Handlers ────────────── */

  const startNewChat = async () => {
    setChatPendingAiAction(null);
    setSelectedProject(null);
    setInput("");
    if (chatDbMode && user?.id) {
      const res = await createChatConversation(user.id, CHAT_DRAFT_PROJECT_NAME);
      if (!res.ok) {
        toast({ title: "Could not start chat", description: res.message, variant: "destructive" });
      } else {
        setSelectedChatConversationId(res.id);
        setDbMessages([]);
        void refreshDbConvos();
      }
    } else {
      setSelectedChatConversationId(null);
      setDbMessages([]);
    }
    window.setTimeout(() => inputRef.current?.focus(), 50);
  };

  const saveDbMessage = async (
    threadId: string,
    role: ChatMessage["role"],
    content: string,
    actions?: ChatAction[],
    toolTrace?: ChatToolTrace,
  ): Promise<ChatMessage | null> => {
    const ins = await insertChatMessage({ conversationId: threadId, role, content, actions, toolTrace });
    if (!ins.ok) {
      toast({ title: "Could not save message", description: ins.message, variant: "destructive" });
      return null;
    }
    const createdAt = new Date().toISOString();
    const m: ChatMessage = {
      id: ins.id,
      projectId: threadId,
      role,
      content,
      actions,
      toolTrace,
      createdAt,
    };
    setDbMessages((prev) => [...prev, m]);
    void refreshDbConvos();
    return m;
  };

  const sendMessage = async (text: string) => {
    const value = text.trim();
    if (!value || isTyping) return;

    const useAi = hasOpenAiApiKey();
    let remoteProj: Project[] | null = null;
    let employeeList: Employee[] = useAppStore.getState().employees;
    let pool = useAppStore.getState().projects;
    if (isSupabaseConfigured && user?.id) {
      const [rp, re] = await Promise.all([
        fetchProjectsByProfileId(user.id),
        fetchEmployeesByProfileId(user.id),
      ]);
      remoteProj = rp;
      pool = mergeProjectPoolsForNextRef(pool, remoteProj);
      if (re.length > 0) employeeList = re;
    }

    const projectsForExec = mergeProjectPoolsForNextRef(useAppStore.getState().projects, remoteProj);
    const userContent =
      composerFiles.length > 0
        ? `${value}\n\nAttachments: ${composerFiles.map((f) => f.name).join(", ")}`
        : value;

    const MAX_CHAT_BYTES = 4 * 1024 * 1024;
    const composerAttachments: { name: string; mimeType: string; dataUrl: string }[] = [];
    for (const f of composerFiles) {
      if (f.size > MAX_CHAT_BYTES) {
        toast({
          title: "Attachment too large",
          description: `${f.name} exceeds 4 MB. Choose a smaller file.`,
          variant: "destructive",
        });
        return;
      }
    }
    for (let i = 0; i < composerFiles.length; i++) {
      const f = composerFiles[i];
      try {
        composerAttachments.push(await readFileAsDataUrl(f));
      } catch {
        toast({ title: "Couldn't read attachment", description: f.name, variant: "destructive" });
        return;
      }
    }
    const composerAttachment = composerAttachments[0] ?? null;

    if (chatDbMode && user?.id) {
      let threadId = selectedChatConversationId;
      if (!threadId) {
        const c = await createChatConversation(
          user.id,
          useAi ? CHAT_DRAFT_PROJECT_NAME : deriveProjectName(value),
        );
        if (!c.ok) {
          toast({ title: "Could not start chat", description: c.message, variant: "destructive" });
          return;
        }
        threadId = c.id;
        setSelectedChatConversationId(threadId);
        void refreshDbConvos();
      }

      const savedUser = await saveDbMessage(threadId, "user", userContent);
      if (!savedUser) return;

      setInput("");
      setComposerFiles([]);
      setIsTyping(true);

      try {
        if (useAi) {
          const pendingMeta =
            chatPendingAiAction?.threadId === threadId ? chatPendingAiAction : null;
          const pendingForMerge = pendingMeta?.data ?? null;

          const conversationHistory: ChatHistoryTurn[] = [
            ...dbMessages
              .filter((m) => m.role === "user" || m.role === "assistant")
              .slice(-24)
              .map((m) => ({ role: m.role as "user" | "assistant", content: m.content })),
            { role: "user", content: userContent },
          ];

          const turn = await runAssistantChatTurn({
            userMessage: userContent,
            todayIsoDate: new Date().toISOString().split("T")[0],
            projects: projectsForExec,
            employees: employeeList,
            currentUser: {
              id: user.id,
              name: user.name || "User",
              email: user.email,
              organizationName: user.organization?.name,
            },
            pendingExtraction: pendingForMerge,
            pendingFieldPromptCounts: pendingMeta?.fieldPromptCounts,
            conversationHistory,
            dbMode: true,
            userId: user.id,
            composerAttachment,
            composerAttachments: composerAttachments.length > 0 ? composerAttachments : null,
          });

          if (turn.missingFields.length > 0) {
            setChatPendingAiAction({
              threadId,
              data: turn.merged,
              fieldPromptCounts: turn.nextFieldPromptCounts,
            });
          } else {
            setChatPendingAiAction(null);
          }

          const draftTitle = dbConvos.find((c) => c.id === threadId)?.title;
          if (
            turn.executedResult?.createdProjectId &&
            turn.merged.project_name?.trim() &&
            draftTitle === CHAT_DRAFT_PROJECT_NAME
          ) {
            await updateChatConversationTitle(threadId, turn.merged.project_name.trim());
            void refreshDbConvos();
          }

          await saveDbMessage(threadId, "assistant", turn.assistantMessage, undefined, toChatToolTrace(turn.toolExecution));
          if (turn.executedResult && !turn.executedResult.ok) {
            toast({ title: "Action incomplete", description: turn.executedResult.message, variant: "destructive" });
          }
          return;
        }

        await new Promise((r) => window.setTimeout(r, 400));
        await saveDbMessage(threadId, "assistant", AI_OFF_FALLBACK);
      } finally {
        setIsTyping(false);
      }
      return;
    }

    let projectId = selectedProjectId;

    if (!projectId) {
      projectId = addProject(
        {
          name: useAi ? CHAT_DRAFT_PROJECT_NAME : deriveProjectName(value),
          description: useAi ? "Command chat" : "Started from a chat conversation",
          status: "active",
          startDate: new Date().toISOString().split("T")[0],
          endDate: "",
          ownerId: user?.id || "u1",
          memberIds: [user?.id || "u1"],
        },
        { existingProjectsForNextRef: pool },
      );
      setSelectedProject(projectId);
    }

    addChatMessage({
      projectId,
      role: "user",
      content: userContent,
      createdAt: new Date().toISOString(),
    });
    setInput("");
    setComposerFiles([]);
    setIsTyping(true);

    try {
      if (useAi) {
        const pendingMeta =
          chatPendingAiAction?.threadId === projectId ? chatPendingAiAction : null;
        const pendingForMerge = pendingMeta?.data ?? null;

        const conversationHistory: ChatHistoryTurn[] = useAppStore
          .getState()
          .chatMessages.filter(
            (m) => m.projectId === projectId && (m.role === "user" || m.role === "assistant"),
          )
          .slice(-24)
          .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

        const turn = await runAssistantChatTurn({
          userMessage: userContent,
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
          composerAttachment,
          composerAttachments: composerAttachments.length > 0 ? composerAttachments : null,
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

        let assistantProjectId = projectId;
        if (turn.executedResult?.createdProjectId && turn.executedResult.createdProjectId !== projectId) {
          const draftStill = useAppStore.getState().projects.find((p) => p.id === projectId);
          if (draftStill?.name === CHAT_DRAFT_PROJECT_NAME) {
            reassignChatMessagesProjectId(projectId, turn.executedResult.createdProjectId);
            deleteProject(projectId);
            setSelectedProject(turn.executedResult.createdProjectId);
            assistantProjectId = turn.executedResult.createdProjectId;
          }
        }

        addChatMessage({
          projectId: assistantProjectId,
          role: "assistant",
          content: turn.assistantMessage,
          toolTrace: toChatToolTrace(turn.toolExecution),
          createdAt: new Date().toISOString(),
        });
        if (turn.executedResult && !turn.executedResult.ok) {
          toast({ title: "Action incomplete", description: turn.executedResult.message, variant: "destructive" });
        }
        return;
      }

      await new Promise((r) => window.setTimeout(r, 400));
      addChatMessage({
        projectId,
        role: "assistant",
        content: AI_OFF_FALLBACK,
        createdAt: new Date().toISOString(),
      });
    } finally {
      setIsTyping(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const addComposerFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const incoming = Array.from(files);
    setComposerFiles((prev) => {
      const next = [...prev];
      for (const f of incoming) {
        // de-dupe by (name,size,lastModified)
        if (next.some((x) => x.name === f.name && x.size === f.size && x.lastModified === f.lastModified)) continue;
        next.push(f);
      }
      return next.slice(0, 5);
    });
  };

  const removeComposerFile = (idx: number) => {
    setComposerFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleApply = (messageId: string, actionId: string) => {
    applyChatAction(messageId, actionId);
    toast({ title: "Action applied" });
  };

  const handleApplyDbChat = async (msg: ChatMessage, actionId: string) => {
    if (!selectedChatConversationId) return;
    if (!defaultTaskProjectId) {
      toast({
        title: "No project yet",
        description: "Create a project under Projects so tasks from chat can be saved.",
        variant: "destructive",
      });
      return;
    }
    applyChatActionForMessage(msg, actionId, {
      taskProjectId: defaultTaskProjectId,
      persistAppliedToStore: false,
      syncProjectToSupabase: chatDbMode,
    });
    const nextActions = msg.actions?.map((a) => (a.id === actionId ? { ...a, applied: true } : a));
    const up = await updateChatMessageActions(selectedChatConversationId, msg.id, nextActions);
    if (!up.ok) {
      toast({ title: "Could not update message", description: up.message, variant: "destructive" });
      return;
    }
    setDbMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, actions: nextActions } : m)),
    );
    toast({ title: "Action applied" });
  };

  const onActionApply = (messageId: string, actionId: string) => {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    if (chatDbMode && selectedChatConversationId) {
      void handleApplyDbChat(msg, actionId);
      return;
    }
    handleApply(messageId, actionId);
  };

  const copyMessage = (content: string) => {
    navigator.clipboard.writeText(content);
    toast({ title: "Copied to clipboard" });
  };

  /* ────────────── Render ────────────── */

  return (
    <div className="flex h-[100dvh] max-h-[100dvh] min-h-0 flex-col overflow-hidden bg-background supports-[height:100dvh]:h-[100dvh]">
      {/* ─────────────────────────────────────────
          Two-column body
          ───────────────────────────────────────── */}
      <div className="flex min-h-0 flex-1 overflow-x-hidden bg-background">
      {/* ─────────────────────────────────────────
          Conversations panel
          ───────────────────────────────────────── */}
      <AnimatePresence initial={false}>
        {conversationsOpen && (
          <motion.aside
            key="convos"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 288, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
            className="hidden min-h-0 shrink-0 overflow-hidden border-r border-border bg-sidebar md:flex"
          >
            <HomeConversationSidebar
              onStartNewChat={startNewChat}
              onHideDesktop={() => setConversationsOpen(false)}
              chatDbMode={chatDbMode}
              dbConversations={dbConvos}
              selectedChatConversationId={selectedChatConversationId}
              onPickDbConversation={(id) => setSelectedChatConversationId(id)}
              onRenameDbConversation={async (id, title) => {
                const r = await updateChatConversationTitle(id, title);
                if (!r.ok) {
                  toast({ title: "Rename failed", description: r.message, variant: "destructive" });
                }
                void refreshDbConvos();
              }}
              onDeleteDbConversation={async (id) => {
                const r = await deleteChatConversation(id);
                if (!r.ok) {
                  toast({ title: "Delete failed", description: r.message, variant: "destructive" });
                  return;
                }
                if (useAppStore.getState().selectedChatConversationId === id) {
                  setSelectedChatConversationId(null);
                  setDbMessages([]);
                }
                void refreshDbConvos();
              }}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      <Sheet open={mobileDrawerOpen} onOpenChange={setMobileDrawerOpen}>
        <SheetContent
          side="left"
          className="flex w-[min(100vw-1rem,20rem)] max-w-[320px] flex-col border-0 bg-sidebar p-0 [&>button]:hidden"
        >
          <HomeConversationSidebar
            onStartNewChat={startNewChat}
            onCloseMobile={() => setMobileDrawerOpen(false)}
            chatDbMode={chatDbMode}
            dbConversations={dbConvos}
            selectedChatConversationId={selectedChatConversationId}
            onPickDbConversation={(id) => setSelectedChatConversationId(id)}
            onRenameDbConversation={async (id, title) => {
              const r = await updateChatConversationTitle(id, title);
              if (!r.ok) {
                toast({ title: "Rename failed", description: r.message, variant: "destructive" });
              }
              void refreshDbConvos();
            }}
            onDeleteDbConversation={async (id) => {
              const r = await deleteChatConversation(id);
              if (!r.ok) {
                toast({ title: "Delete failed", description: r.message, variant: "destructive" });
                return;
              }
              if (useAppStore.getState().selectedChatConversationId === id) {
                setSelectedChatConversationId(null);
                setDbMessages([]);
              }
              void refreshDbConvos();
            }}
          />
        </SheetContent>
      </Sheet>

      {/* ─────────────────────────────────────────
          Chat thread
          ───────────────────────────────────────── */}
      <div className="flex flex-1 flex-col min-w-0">
        {/* Thread header */}
        <div className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 border-b border-border px-3 py-2 sm:h-14 sm:gap-x-3 sm:px-4 sm:py-0 lg:px-6">
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-muted-foreground hover:text-foreground md:hidden"
              onClick={() => setMobileDrawerOpen(true)}
              title="Conversations"
            >
              <MessageSquarePlus className="h-4 w-4" />
            </Button>
            {!conversationsOpen && (
              <Button
                variant="ghost"
                size="icon"
                className="hidden h-8 w-8 text-muted-foreground hover:text-foreground md:inline-flex"
                onClick={() => setConversationsOpen(true)}
                title="Show conversations"
              >
                <PanelLeftOpen className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/15 text-primary">
              <Bot className="h-4 w-4" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold">
                {chatDbMode ? activeConvoTitle || "New chat" : activeProject?.name || "New chat"}
              </div>
              <div className="truncate text-[11px] text-muted-foreground">
                {chatDbMode
                  ? selectedChatConversationId
                    ? `${messages.length} message${messages.length === 1 ? "" : "s"}`
                    : "Start typing to begin"
                  : activeProject
                    ? `${messages.length} message${messages.length === 1 ? "" : "s"} · ${activeProject.status}`
                    : "Start typing to begin"}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center justify-end gap-1.5 sm:gap-2">
            {!chatDbMode && activeProject ? (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-8 gap-1 px-2 text-muted-foreground hover:text-foreground sm:gap-1.5 sm:px-3"
                  onClick={() => navigate(`/app/projects/${activeProject.id}`)}
                >
                  <span className="hidden sm:inline">Open project</span>
                  <span className="sm:hidden">Open</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </Button>
                <Button variant="outline" size="sm" className="h-8 shrink-0 gap-1 px-2 sm:gap-1.5 sm:px-3" onClick={startNewChat}>
                  <Plus className="h-3 w-3 shrink-0" />
                  <span className="hidden sm:inline">New</span>
                </Button>
              </>
            ) : chatDbMode && selectedChatConversationId ? (
              <Button variant="outline" size="sm" className="h-8 shrink-0 gap-1 px-2 sm:gap-1.5 sm:px-3" onClick={() => void startNewChat()}>
                <Plus className="h-3 w-3 shrink-0" />
                <span className="hidden sm:inline">New</span>
              </Button>
            ) : null}
            <HomeProfileMenu />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-hidden">
          <ScrollArea className="h-full">
            <div className="mx-auto w-full max-w-[42rem] px-3 py-6 sm:px-5 sm:py-9">
              <AnimatePresence mode="wait">
                {showWelcome ? (
                  <motion.div
                    key="welcome"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.3, ease: "easeOut" }}
                    className="pt-8 pb-4"
                  >
                    {/* Greeting */}
                    <div className="text-center mb-10">
                      <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-primary text-primary-foreground shadow-sm ring-1 ring-border/40">
                        <Bot className="h-5 w-5" />
                      </div>
                      <h1 className="font-heading text-balance text-2xl tracking-tight sm:text-4xl md:text-display">
                        {greeting.greet},{" "}
                        <span className="text-gradient-primary">{greeting.first}</span>
                      </h1>
                      <p className="mt-2 text-body text-muted-foreground">
                        How can I help you ship today?
                      </p>
                    </div>

                    {/* Prompt cards */}
                    <div className="grid gap-2.5 sm:grid-cols-2">
                      {PROMPT_SUGGESTIONS.map((s, i) => (
                        <motion.button
                          key={s.title}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.25, delay: 0.05 + i * 0.04, ease: "easeOut" }}
                          onClick={() => sendMessage(s.prompt)}
                          className="group rounded-xl px-4 py-3.5 text-left transition-colors ring-1 ring-inset ring-border/50 bg-background/60 hover:bg-muted/15"
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground group-hover:bg-primary/15 group-hover:text-primary transition-colors">
                              <s.icon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium leading-tight">{s.title}</p>
                              <p className="mt-0.5 text-[12px] text-muted-foreground leading-relaxed">
                                {s.subtitle}
                              </p>
                            </div>
                          </div>
                        </motion.button>
                      ))}
                    </div>

                    {/* Tip */}
                    <p className="mt-8 text-center text-[11px] text-muted-foreground">
                      ProjectAI proposes — you approve. Nothing is added until you{" "}
                      <span className="text-foreground">Apply</span>.
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key="thread"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-8 pb-2"
                  >
                    <AnimatePresence initial={false}>
                      {messages.map((msg) => (
                        <motion.div
                          key={msg.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.22, ease: [0.25, 0.46, 0.45, 0.94] }}
                        >
                          <ChatMessageRow
                            msg={msg}
                            onCopy={copyMessage}
                            onApply={onActionApply}
                            copyReveal="mobile_visible"
                          />
                        </motion.div>
                      ))}
                    </AnimatePresence>

                    {isTyping && <ChatTypingIndicator />}
                  </motion.div>
                )}
              </AnimatePresence>
              <div ref={bottomRef} />
            </div>
          </ScrollArea>
        </div>

        {/* Quick follow-up chips (only when there's an active conversation) */}
        {!showWelcome && (
          <div className="border-t border-border/60">
            <div className="mx-auto flex max-w-[42rem] gap-2 overflow-x-auto px-3 py-2.5 scrollbar-hide sm:px-5">
              {QUICK_FOLLOWUPS.map((p) => (
                <button
                  key={p}
                  onClick={() => sendMessage(p)}
                  disabled={isTyping}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] text-muted-foreground transition-colors ring-1 ring-inset ring-border/40 bg-background/50 hover:bg-muted/25 hover:text-foreground disabled:opacity-50"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-border/50 bg-background/90 backdrop-blur-md supports-[backdrop-filter]:bg-background/75">
          <div className="mx-auto w-full max-w-[42rem] px-3 py-3 sm:px-5 sm:py-4">
            <ChatComposerPill
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onSend={() => sendMessage(input)}
              placeholder={
                showWelcome ? "Ask anything" : `Reply to ${activeProject?.name || "this chat"}…`
              }
              disabled={isTyping}
              sendDisabled={!input.trim() || isTyping}
              attachable
              attachMultiple
              attachAccept="image/*,application/pdf"
              onAttachFiles={addComposerFiles}
              attachmentsSlot={
                composerFiles.length > 0 ? (
                  <div className="flex flex-wrap gap-2 rounded-xl border border-white/[0.08] bg-zinc-950/50 px-3 py-2.5">
                    {composerFiles.map((f, idx) => (
                      <ComposerAttachmentTile
                        key={`${idx}-${f.name}-${f.size}-${f.lastModified}`}
                        file={f}
                        onRemove={() => removeComposerFile(idx)}
                      />
                    ))}
                  </div>
                ) : null
              }
              footer={
                <p className="pt-1 text-center text-[11px] text-muted-foreground">
                  ProjectAI may propose changes — review before applying.
                </p>
              }
            />
          </div>
        </div>
      </div>
      </div>
    </div>
  );
}
