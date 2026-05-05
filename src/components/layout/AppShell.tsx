import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAppStore } from "@/store/useAppStore";
import { ThemeToggle } from "./ThemeToggle";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  FolderKanban,
  CheckSquare,
  BarChart3,
  Settings,
  HelpCircle,
  ChevronsLeft,
  ChevronsRight,
  Menu,
  LogOut,
  Bot,
  Users,
  Wallet,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { cn } from "@/lib/utils";
import { useEffect, useState } from "react";

const PRIMARY_NAV = [
  { to: "/app/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/app/projects", icon: FolderKanban, label: "Projects" },
  { to: "/app/tasks", icon: CheckSquare, label: "Tasks" },
  { to: "/app/gantt", icon: BarChart3, label: "Timeline" },
];

const WORKSPACE_NAV = [
  { to: "/app/employees", icon: Users, label: "Team" },
  { to: "/app/payments", icon: Wallet, label: "Payments" },
];

const SUPPORT_NAV = [
  { to: "/app/settings", icon: Settings, label: "Settings" },
  { to: "/app/help", icon: HelpCircle, label: "Help" },
];

function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <Link
      to="/app"
      title="Home"
      className={cn(
        "flex h-14 items-center transition-opacity hover:opacity-90",
        collapsed ? "justify-center px-2" : "gap-2.5 px-4",
      )}
    >
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-primary shadow-glow">
        <Bot className="h-4 w-4 text-primary-foreground" />
      </div>
      {!collapsed && (
        <div className="leading-tight">
          <div className="font-heading text-[15px] font-semibold tracking-tight">ProjectAI</div>
          <div className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Workspace</div>
        </div>
      )}
    </Link>
  );
}

function NavItem({
  to,
  icon: Icon,
  label,
  end,
  badge,
  collapsed,
  onClick,
}: {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  end?: boolean;
  badge?: string;
  collapsed: boolean;
  onClick?: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      title={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          "group relative flex items-center rounded-md text-sm transition-colors duration-150 ease-out",
          collapsed ? "h-9 w-9 mx-auto justify-center" : "gap-2.5 px-2.5 py-2",
          isActive
            ? "bg-muted/70 text-foreground"
            : "text-muted-foreground hover:text-foreground hover:bg-muted/40",
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive && !collapsed && (
            <span className="absolute left-0 top-1/2 -translate-y-1/2 h-4 w-0.5 rounded-full bg-primary" />
          )}
          <Icon className={cn("h-4 w-4 shrink-0", isActive && "text-foreground")} />
          {!collapsed && (
            <>
              <span className="flex-1 truncate">{label}</span>
              {badge && (
                <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                  {badge}
                </span>
              )}
            </>
          )}
        </>
      )}
    </NavLink>
  );
}

export function AppShell() {
  const { sidebarCollapsed, toggleSidebar, user, logout } = useAppStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Cmd/Ctrl-K → focus the AI home
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        navigate("/app");
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [navigate]);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {/* Mobile overlay */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-40 bg-background/70 backdrop-blur-sm lg:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Sidebar */}
      <motion.aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col border-r border-sidebar-border bg-sidebar",
          "lg:relative lg:z-auto",
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
        animate={{ width: sidebarCollapsed ? 60 : 248 }}
        transition={{ duration: 0.2, ease: "easeOut" }}
      >
        <Brand collapsed={sidebarCollapsed} />

        {/* Quick action / search */}
        <div className={cn("px-3", sidebarCollapsed && "px-2")}>
          {sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => navigate("/app")}
              title="Ask AI (Ctrl or ⌘ + K)"
              className="mx-auto flex h-9 w-9 items-center justify-center rounded-md border border-border/80 bg-card/80 text-[10px] font-semibold tracking-wide text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
            >
              AI
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigate("/app")}
              className="group flex w-full items-center justify-between gap-2 rounded-md border border-border/80 bg-card/80 px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-muted/50"
            >
              <span className="truncate">Ask AI</span>
              <kbd className="hidden shrink-0 rounded border border-border/70 bg-muted/40 px-1.5 py-0.5 font-mono text-[10px] font-normal text-muted-foreground md:inline">
                ⌘K
              </kbd>
            </button>
          )}
        </div>

        {/* Nav sections */}
        <nav className="mt-4 flex-1 overflow-y-auto px-2.5 space-y-6 scrollbar-hide">
          <div className="space-y-0.5">
            {!sidebarCollapsed && (
              <p className="px-2 pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground/70">
                Workspace
              </p>
            )}
            {PRIMARY_NAV.map((item) => (
              <NavItem key={item.to} {...item} collapsed={sidebarCollapsed} onClick={() => setMobileOpen(false)} />
            ))}
          </div>

          <div className="space-y-0.5">
            {!sidebarCollapsed && (
              <p className="px-2 pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground/70">
                Operations
              </p>
            )}
            {WORKSPACE_NAV.map((item) => (
              <NavItem key={item.to} {...item} collapsed={sidebarCollapsed} onClick={() => setMobileOpen(false)} />
            ))}
          </div>

          <div className="space-y-0.5">
            {!sidebarCollapsed && (
              <p className="px-2 pb-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground/70">
                Account
              </p>
            )}
            {SUPPORT_NAV.map((item) => (
              <NavItem key={item.to} {...item} collapsed={sidebarCollapsed} onClick={() => setMobileOpen(false)} />
            ))}
          </div>
        </nav>

        {/* Collapse toggle (desktop) */}
        <div className="hidden lg:flex items-center justify-end px-2 py-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground"
            onClick={toggleSidebar}
            title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {sidebarCollapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
          </Button>
        </div>

        {/* User */}
        <div className="border-t border-sidebar-border p-2.5">
          <div className={cn("flex items-center gap-2.5", sidebarCollapsed && "justify-center")}>
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary text-xs font-semibold ring-1 ring-primary/25">
              {user?.name?.charAt(0) || "U"}
            </div>
            {!sidebarCollapsed && (
              <>
                <div className="flex-1 min-w-0">
                  <p className="truncate text-sm font-medium leading-tight">{user?.name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{user?.email}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  onClick={() => setLogoutConfirmOpen(true)}
                  title="Log out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </Button>
              </>
            )}
          </div>
        </div>
      </motion.aside>

      {/* Main */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Topbar */}
        <header className="flex h-14 items-center gap-3 border-b border-border px-4 lg:px-6">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Breadcrumb-ish current section */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="hidden sm:inline">Workspace</span>
            <span className="hidden sm:inline opacity-50">/</span>
            <span className="text-foreground font-medium capitalize">
              {(() => {
                const parts = location.pathname.split("/").filter(Boolean);
                const last = parts[parts.length - 1];
                if (!last || last === "app" || last === "chat") return "Home";
                return last.replace("-", " ");
              })()}
            </span>
          </div>

          <div className="flex-1" />

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 border-border/70 bg-transparent px-3 text-xs font-medium text-foreground shadow-none hover:bg-muted/50 sm:text-sm"
            onClick={() => navigate("/app")}
            title="Ask AI (Ctrl or ⌘ + K)"
          >
            <span>Ask AI</span>
            <kbd className="ml-2 hidden rounded border border-border/60 bg-muted/30 px-1.5 py-px font-mono text-[10px] font-normal text-muted-foreground md:inline">
              ⌘K
            </kbd>
          </Button>

          <Button size="sm" className="gap-1.5" onClick={() => navigate("/app/projects")}>
            <Plus className="h-3.5 w-3.5" />
            New
          </Button>

          <ThemeToggle />
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-y-auto">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="h-full"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <AlertDialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen}>
        <AlertDialogContent className="z-[100] w-[calc(100vw-2rem)] max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle>Log out?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-sm text-muted-foreground">
                You will need to sign in again to access your workspace.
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
    </div>
  );
}
