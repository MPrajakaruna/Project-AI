import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Search,
  MessageSquarePlus,
  PanelLeftClose,
  MoreHorizontal,
  Pencil,
  ExternalLink,
  Copy,
  Trash2,
  LogOut,
  ArrowRight,
  CalendarClock,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import type { DbChatConversationSummary } from "@/lib/chat-conversations-db";
import type { Project } from "@/types";

type Conversation = {
  id: string;
  name: string;
  lastMessage: string;
  lastMessageAt: string;
  messageCount: number;
  status: Project["status"];
};

function mapDbSummaryToConversation(c: DbChatConversationSummary): Conversation {
  return {
    id: c.id,
    name: c.title,
    lastMessage: c.lastPreview,
    lastMessageAt: c.lastMessageAt,
    messageCount: c.messageCount,
    status: "active",
  };
}

type ConvoTimeFilter = "all" | "today" | "3d" | "7d" | "30d";

function passesConvoTimeFilter(lastMessageAt: string, filter: ConvoTimeFilter): boolean {
  if (filter === "all") return true;
  const t = new Date(lastMessageAt || 0).getTime();
  if (Number.isNaN(t)) return false;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (filter === "today") return t >= startOfToday;
  const days = filter === "3d" ? 3 : filter === "7d" ? 7 : 30;
  return t >= Date.now() - days * 86_400_000;
}

function relativeTime(iso: string): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return "just now";
  const min = Math.floor(ms / 60000);
  const hrs = Math.floor(ms / 3600000);
  const days = Math.floor(ms / 86400000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m`;
  if (hrs < 24) return `${hrs}h`;
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function bucketByDate(convos: Conversation[]): { label: string; items: Conversation[] }[] {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const sevenDaysAgo = startOfToday - 7 * 86_400_000;
  const thirtyDaysAgo = startOfToday - 30 * 86_400_000;

  const today: Conversation[] = [];
  const yesterday: Conversation[] = [];
  const lastWeek: Conversation[] = [];
  const lastMonth: Conversation[] = [];
  const older: Conversation[] = [];

  for (const c of convos) {
    const t = new Date(c.lastMessageAt || 0).getTime();
    if (t >= startOfToday) today.push(c);
    else if (t >= startOfYesterday) yesterday.push(c);
    else if (t >= sevenDaysAgo) lastWeek.push(c);
    else if (t >= thirtyDaysAgo) lastMonth.push(c);
    else older.push(c);
  }

  return [
    { label: "Today", items: today },
    { label: "Yesterday", items: yesterday },
    { label: "Previous 7 days", items: lastWeek },
    { label: "Previous 30 days", items: lastMonth },
    { label: "Older", items: older },
  ].filter((g) => g.items.length > 0);
}

type HomeConversationSidebarProps = {
  onStartNewChat: () => void | Promise<void>;
  onCloseMobile?: () => void;
  onHideDesktop?: () => void;
  /** When true, sidebar lists Supabase `chat_conversations` instead of project-backed threads. */
  chatDbMode?: boolean;
  dbConversations?: DbChatConversationSummary[];
  selectedChatConversationId?: string | null;
  onPickDbConversation?: (id: string) => void;
  onRenameDbConversation?: (id: string, title: string) => void | Promise<void>;
  onDeleteDbConversation?: (id: string) => void | Promise<void>;
};

export function HomeConversationSidebar({
  onStartNewChat,
  onCloseMobile,
  onHideDesktop,
  chatDbMode = false,
  dbConversations = [],
  selectedChatConversationId = null,
  onPickDbConversation,
  onRenameDbConversation,
  onDeleteDbConversation,
}: HomeConversationSidebarProps) {
  const {
    projects,
    chatMessages,
    selectedProjectId,
    setSelectedProject,
    updateProject,
    deleteProject,
    logout,
    isAuthenticated,
  } = useAppStore();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [convoSearch, setConvoSearch] = useState("");
  const [convoTimeFilter, setConvoTimeFilter] = useState<ConvoTimeFilter>("all");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  const conversations: Conversation[] = useMemo(() => {
    if (chatDbMode) {
      return dbConversations.map(mapDbSummaryToConversation).sort((a, b) => (b.lastMessageAt || "").localeCompare(a.lastMessageAt || ""));
    }
    return projects
      .map((p) => {
        const msgs = chatMessages.filter((m) => m.projectId === p.id);
        const last = msgs[msgs.length - 1];
        return {
          id: p.id,
          name: p.name,
          lastMessage:
            last?.content.replace(/\s+/g, " ").trim() || (p.description || "No messages yet"),
          lastMessageAt: last?.createdAt || p.updatedAt || p.createdAt,
          messageCount: msgs.length,
          status: p.status,
        };
      })
      .sort((a, b) => (b.lastMessageAt || "").localeCompare(a.lastMessageAt || ""));
  }, [chatDbMode, dbConversations, projects, chatMessages]);

  const filteredConversations = useMemo(() => {
    const q = convoSearch.trim().toLowerCase();
    return conversations.filter((c) => {
      if (!passesConvoTimeFilter(c.lastMessageAt, convoTimeFilter)) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q) || c.lastMessage.toLowerCase().includes(q);
    });
  }, [conversations, convoSearch, convoTimeFilter]);

  const buckets = useMemo(() => bucketByDate(filteredConversations), [filteredConversations]);

  const startRename = (id: string, current: string) => {
    setRenamingId(id);
    setRenameValue(current);
  };

  const commitRename = () => {
    if (renamingId && renameValue.trim()) {
      if (chatDbMode && onRenameDbConversation) {
        void onRenameDbConversation(renamingId, renameValue.trim());
      } else {
        updateProject(renamingId, { name: renameValue.trim() });
      }
    }
    setRenamingId(null);
    setRenameValue("");
  };

  const pickConversation = (id: string) => {
    if (chatDbMode && onPickDbConversation) onPickDbConversation(id);
    else setSelectedProject(id);
    onCloseMobile?.();
  };

  return (
    <>
      <div className="flex h-full w-full min-w-0 max-w-full flex-col bg-sidebar md:w-[288px]">
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-border/70 px-3 sm:px-4">
          <div className="min-w-0 leading-tight">
            <div className="truncate font-heading text-[15px] font-semibold tracking-tight text-foreground">Project AI</div>
            <div className="truncate text-[11px] font-medium text-muted-foreground">Conversations</div>
          </div>
          {onHideDesktop && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 shrink-0 text-muted-foreground"
              onClick={onHideDesktop}
              title="Hide"
            >
              <PanelLeftClose className="h-4 w-4" />
            </Button>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-b border-border/40 px-3 pb-3 pt-3">
          <Button
            onClick={() => {
              void onStartNewChat();
              onCloseMobile?.();
            }}
            className="h-9 w-full justify-start gap-2 bg-gradient-primary text-sm text-primary-foreground hover:opacity-90"
            variant="default"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            New chat
          </Button>
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search conversations…"
              value={convoSearch}
              onChange={(e) => setConvoSearch(e.target.value)}
              className="h-8 bg-background/60 pl-8 text-xs focus:bg-background"
            />
          </div>
          <div className="space-y-1.5 pt-0.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-muted-foreground/90">
                Last activity
              </span>
              <CalendarClock className="h-3.5 w-3.5 shrink-0 text-muted-foreground/70" aria-hidden />
            </div>
            <Select value={convoTimeFilter} onValueChange={(v) => setConvoTimeFilter(v as ConvoTimeFilter)}>
              <SelectTrigger
                className="h-8 w-full border-border/80 bg-background/60 text-xs shadow-none focus:ring-1 focus:ring-primary/30"
                aria-label="Filter conversations by last activity"
              >
                <SelectValue placeholder="Time range" />
              </SelectTrigger>
              <SelectContent
                align="start"
                position="popper"
                className="z-[100] min-w-[var(--radix-select-trigger-width)]"
              >
                <SelectItem value="all" className="text-xs">
                  Any time
                </SelectItem>
                <SelectItem value="today" className="text-xs">
                  Today
                </SelectItem>
                <SelectItem value="3d" className="text-xs">
                  Last 3 days
                </SelectItem>
                <SelectItem value="7d" className="text-xs">
                  Last 7 days
                </SelectItem>
                <SelectItem value="30d" className="text-xs">
                  Last 30 days
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <ScrollArea className="min-h-0 flex-1 px-2 pt-1">
          {buckets.length === 0 ? (
            <div className="px-3 py-10 text-center">
              <p className="text-xs text-muted-foreground">
                {convoSearch
                  ? "No matches for your search."
                  : convoTimeFilter !== "all"
                    ? "No chats in this time range."
                    : "Start a new chat to begin."}
              </p>
            </div>
          ) : (
            <div className="space-y-6 pb-4">
              {buckets.map((bucket) => (
                <div key={bucket.label}>
                  <p className="px-2 pb-2 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground/80">
                    {bucket.label}
                  </p>
                  <ul className="space-y-1">
                    {bucket.items.map((c) => {
                      const isActive =
                        chatDbMode && selectedChatConversationId
                          ? c.id === selectedChatConversationId
                          : c.id === selectedProjectId;
                      const isRenaming = renamingId === c.id;
                      return (
                        <li key={c.id}>
                          <div
                            className={cn(
                              "flex min-h-[3.25rem] items-stretch gap-0.5 rounded-lg border px-2 py-1.5 transition-colors",
                              isActive
                                ? "border-border/80 bg-background/80 text-foreground shadow-sm"
                                : "border-transparent text-muted-foreground hover:border-border/50 hover:bg-background/35 hover:text-foreground",
                            )}
                          >
                            {isRenaming ? (
                              <input
                                autoFocus
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                onBlur={commitRename}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitRename();
                                  if (e.key === "Escape") {
                                    setRenamingId(null);
                                    setRenameValue("");
                                  }
                                }}
                                className="min-w-0 flex-1 rounded-md border border-primary/40 bg-background px-2 py-1.5 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/25"
                              />
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="min-w-0 flex-1 rounded-md px-1 py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                                  onClick={() => pickConversation(c.id)}
                                >
                                  <div className="flex items-baseline justify-between gap-2">
                                    <p className="truncate text-sm font-medium text-foreground">{c.name}</p>
                                    <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                                      {relativeTime(c.lastMessageAt)}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-muted-foreground/85">
                                    {c.lastMessage}
                                  </p>
                                </button>
                                <div className="flex shrink-0 items-start pt-0.5">
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground hover:bg-background/80 hover:text-foreground"
                                        title="Chat actions"
                                        aria-label={`Actions for ${c.name}`}
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <MoreHorizontal className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" sideOffset={4} className="z-[100] w-48">
                                      <DropdownMenuItem onClick={() => startRename(c.id, c.name)}>
                                        <Pencil className="mr-2 h-3.5 w-3.5" />
                                        Rename
                                      </DropdownMenuItem>
                                      {!chatDbMode ? (
                                        <DropdownMenuItem
                                          onClick={() => {
                                            navigate(`/app/projects/${c.id}`);
                                            onCloseMobile?.();
                                          }}
                                        >
                                          <ExternalLink className="mr-2 h-3.5 w-3.5" />
                                          Open project
                                        </DropdownMenuItem>
                                      ) : null}
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => {
                                          navigator.clipboard.writeText(c.name);
                                          toast({ title: "Copied conversation name" });
                                        }}
                                      >
                                        <Copy className="mr-2 h-3.5 w-3.5" />
                                        Copy name
                                      </DropdownMenuItem>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        className="text-destructive focus:text-destructive"
                                        onClick={() => setDeleteTarget({ id: c.id, name: c.name })}
                                      >
                                        <Trash2 className="mr-2 h-3.5 w-3.5" />
                                        Delete chat
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        <div className="shrink-0 border-t border-border/60 bg-background/40 px-3 py-3 text-[11px] text-muted-foreground">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate">
              {chatDbMode
                ? `${dbConversations.length} chat${dbConversations.length === 1 ? "" : "s"}`
                : `${projects.length} project${projects.length === 1 ? "" : "s"} in workspace`}
            </span>
            <Link
              to="/app/dashboard"
              onClick={() => onCloseMobile?.()}
              className="inline-flex shrink-0 items-center gap-1 transition-colors hover:text-foreground"
            >
              Manage <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
        {isAuthenticated && (
          <div className="shrink-0 border-t border-border/60 bg-background/50 px-3 py-2.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 w-full justify-center gap-2 border-border/80 bg-background/60 text-[12px] font-medium text-muted-foreground hover:bg-background hover:text-foreground"
              onClick={() => setLogoutConfirmOpen(true)}
            >
              <LogOut className="h-3.5 w-3.5 shrink-0 opacity-80" />
              Log out
            </Button>
          </div>
        )}
      </div>

      <AlertDialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent className="z-[110] w-[calc(100vw-2rem)] max-w-md sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this chat?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-sm text-muted-foreground">
                {chatDbMode ? (
                  <>
                    This permanently deletes the conversation{" "}
                    <span className="font-medium text-foreground">{deleteTarget?.name}</span> and all of its messages.
                    You cannot undo this.
                  </>
                ) : (
                  <>
                    This permanently removes the project{" "}
                    <span className="font-medium text-foreground">{deleteTarget?.name}</span>, including messages, tasks,
                    and related demo data. You cannot undo this.
                  </>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="mt-0">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (!deleteTarget) return;
                if (chatDbMode && onDeleteDbConversation) {
                  void onDeleteDbConversation(deleteTarget.id);
                } else {
                  deleteProject(deleteTarget.id);
                }
                setDeleteTarget(null);
                onCloseMobile?.();
                toast({
                  title: "Chat deleted",
                  description: chatDbMode ? "Conversation was removed." : "Project and conversation were removed.",
                });
              }}
            >
              Delete chat
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen}>
        <AlertDialogContent className="z-[110] w-[calc(100vw-2rem)] max-w-md sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Log out?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-sm text-muted-foreground">
                You will need to sign in again to access your workspace and conversations.
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-0">
            <AlertDialogCancel className="mt-0">Stay signed in</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                logout();
                setLogoutConfirmOpen(false);
                navigate("/auth/login", { replace: true });
              }}
            >
              Log out
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
