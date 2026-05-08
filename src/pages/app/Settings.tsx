import { useAppStore } from "@/store/useAppStore";
import { useTheme } from "@/components/layout/ThemeProvider";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { LogOut, AlertTriangle, Building2, Mail, User, Phone, MapPin, Calendar, MessageCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-6 lg:grid-cols-[260px_1fr] lg:gap-10">
      <div>
        <h2 className="text-sm font-semibold">{title}</h2>
        {description && <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{description}</p>}
      </div>
      <div className="rounded-lg border border-border bg-card divide-y divide-border">{children}</div>
    </section>
  );
}

function Row({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 px-5 py-4">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{hint}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function ProfileDetailRow({
  icon: Icon,
  label,
  value,
  multiline,
}: {
  icon?: React.ComponentType<{ className?: string }>;
  label: string;
  value: string | null | undefined;
  multiline?: boolean;
}) {
  const display = value?.trim() ? value.trim() : "—";
  return (
    <div className="flex gap-3 px-5 py-3.5 border-b border-border last:border-b-0">
      {Icon ? (
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground">
          <Icon className="h-4 w-4" />
        </div>
      ) : null}
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p
          className={cn(
            "mt-0.5 text-sm text-foreground",
            multiline && "whitespace-pre-wrap break-words leading-relaxed",
          )}
        >
          {display}
        </p>
      </div>
    </div>
  );
}

export default function Settings() {
  const { user, logout } = useAppStore();
  const { theme, setTheme } = useTheme();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const org = user?.organization;
  const profileImage = user?.avatarUrl || org?.logoUrl || undefined;
  const initials =
    user?.name
      ?.split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?";

  return (
    <div className="px-6 lg:px-8 py-8 max-w-[1200px] mx-auto space-y-12">
      <div>
        <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2">Account</p>
        <h1 className="font-heading text-heading-lg">Settings</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Manage your profile, appearance, and notifications.
        </p>
      </div>

      <Section
        title="Your profile"
        description="Personal details from your account. Edits from the app are coming soon — values reflect your saved signup data."
      >
        <div className="divide-y divide-border">
          <div className="flex flex-col gap-5 px-5 py-6 sm:flex-row sm:items-center">
            <Avatar className="h-20 w-20 shrink-0 border border-border shadow-sm">
              {profileImage ? (
                <AvatarImage src={profileImage} alt="" className="object-cover" />
              ) : null}
              <AvatarFallback className="text-lg font-semibold">{initials}</AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-heading text-xl font-semibold tracking-tight truncate">{user?.name || "—"}</p>
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Mail className="h-4 w-4 shrink-0 opacity-70" />
                <span className="truncate">{user?.email || "—"}</span>
              </p>
              {user?.id ? (
                <p className="text-[11px] text-muted-foreground font-mono truncate pt-1" title={user.id}>
                  Account ID · {user.id}
                </p>
              ) : null}
            </div>
          </div>
          <ProfileDetailRow icon={User} label="Full name" value={user?.name} />
          <ProfileDetailRow icon={Mail} label="Email" value={user?.email} />
        </div>
      </Section>

      <Section
        title="Organisation"
        description="Company or guild details you provided when you registered."
      >
        {org ? (
          <div className="divide-y divide-border">
            {org.logoUrl ? (
              <div className="px-5 py-5">
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground mb-3">Logo</p>
                <div className="flex items-start gap-4">
                  <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-border bg-muted/40">
                    <img
                      src={org.logoUrl}
                      alt={`${org.name} logo`}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <p className="text-xs text-muted-foreground break-all leading-relaxed min-w-0 flex-1">{org.logoUrl}</p>
                </div>
              </div>
            ) : null}
            <ProfileDetailRow icon={Building2} label="Organisation name" value={org.name} />
            <ProfileDetailRow icon={Calendar} label="Year established" value={org.establishedYear} />
            <ProfileDetailRow icon={Phone} label="Contact number" value={org.phone} />
            <ProfileDetailRow icon={MessageCircle} label="WhatsApp" value={org.whatsapp} />
            <ProfileDetailRow icon={MapPin} label="Address" value={org.address} multiline />
          </div>
        ) : (
          <div className="px-5 py-10 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground mb-3">
              <Building2 className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium">No organisation profile</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-sm mx-auto leading-relaxed">
              Organisation details appear here after you complete registration with company information.
            </p>
          </div>
        )}
      </Section>

      <Section
        title="Appearance"
        description="Choose how ProjectAI looks. Dark mode is recommended."
      >
        <Row
          label="Theme"
          hint="Match your operating system, or pick a fixed mode."
        >
          <Select value={theme} onValueChange={(v) => setTheme(v as "light" | "dark" | "system")}>
            <SelectTrigger className="w-32 h-9 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="light">Light</SelectItem>
              <SelectItem value="dark">Dark</SelectItem>
              <SelectItem value="system">System</SelectItem>
            </SelectContent>
          </Select>
        </Row>
      </Section>

      <Section
        title="Notifications"
        description="Decide what we email and notify you about."
      >
        <Row label="Email notifications" hint="Receive updates about your projects.">
          <Switch defaultChecked />
        </Row>
        <Row label="Task reminders" hint="Reminders for upcoming and overdue deadlines.">
          <Switch defaultChecked />
        </Row>
        <Row label="AI responses" hint="Notify me when ProjectAI completes an action.">
          <Switch defaultChecked />
        </Row>
      </Section>

      <Section title="Danger zone" description="Actions in this area are irreversible.">
        <div className="px-5 py-4 flex items-center justify-between gap-6">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-destructive/15 text-destructive">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium">Sign out of your account</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                You'll need to sign back in to access your workspace.
              </p>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={handleLogout} className="gap-1.5">
            <LogOut className="h-3.5 w-3.5" /> Log out
          </Button>
        </div>
      </Section>
    </div>
  );
}
