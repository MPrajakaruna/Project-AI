import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { Bot, ArrowRight, ArrowLeft, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import {
  clearPendingLandingChat,
  consumePendingLandingChat,
  hasPendingLandingChat,
} from "@/lib/landing-chat-handoff";
import { signUpProfile } from "@/lib/auth-profiles";

const PERKS = [
  "Reviewable AI actions before anything is applied",
  "Auto-generated tasks, milestones, and timelines",
  "Free for academic and student teams",
];

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export default function Register() {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [orgName, setOrgName] = useState("");
  const [establishedYear, setEstablishedYear] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [address, setAddress] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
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

  useEffect(() => {
    return () => {
      if (logoPreview) URL.revokeObjectURL(logoPreview);
    };
  }, [logoPreview]);

  const onLogoFile = (file: File | undefined) => {
    if (!file) {
      setLogoFile(null);
      setLogoPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast({ title: "Logo too large", description: "Use an image under 2 MB.", variant: "destructive" });
      return;
    }
    setLogoFile(file);
    setLogoPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  const validateStep1 = () => {
    if (!name.trim() || !email.trim() || !password) {
      toast({ title: "Please fill in all fields", variant: "destructive" });
      return false;
    }
    if (password.length < 8) {
      toast({ title: "Password too short", description: "Use at least 8 characters.", variant: "destructive" });
      return false;
    }
    return true;
  };

  const validateStep2 = () => {
    if (!orgName.trim()) {
      toast({ title: "Organisation name required", variant: "destructive" });
      return false;
    }
    const year = parseInt(establishedYear, 10);
    const y = new Date().getFullYear();
    if (!establishedYear.trim() || Number.isNaN(year) || year < 1800 || year > y) {
      toast({
        title: "Invalid year",
        description: `Enter a year between 1800 and ${y}.`,
        variant: "destructive",
      });
      return false;
    }
    if (!phone.trim() || !whatsapp.trim()) {
      toast({ title: "Please add contact number and WhatsApp", variant: "destructive" });
      return false;
    }
    if (!address.trim()) {
      toast({ title: "Please enter an address", variant: "destructive" });
      return false;
    }
    return true;
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) {
      if (!validateStep1()) return;
      setStep(2);
      return;
    }
    if (!validateStep2()) return;

    setLoading(true);
    try {
      const created = await signUpProfile({
        fullName: name.trim(),
        email,
        password,
        organisationName: orgName.trim(),
        yearEstablished: parseInt(establishedYear, 10),
        contactNumber: phone.trim(),
        whatsappNumber: whatsapp.trim(),
        address: address.trim(),
        logoFile,
      });
      if (!created.ok) {
        toast({
          title: "Could not create account",
          description: created.message,
          variant: "destructive",
        });
        return;
      }
      login(created.email, password, {
        userId: created.userId,
        name: created.name,
        organization: created.organization,
      });
    } finally {
      setLoading(false);
    }
    const pending = consumePendingLandingChat();
    if (pending) {
      toast({ title: "Account created", description: "Opening your workspace chat." });
      navigate("/app/chat", {
        replace: true,
        state: { initialMessage: pending.initialMessage, response: pending.response },
      });
      return;
    }
    toast({ title: "Account created" });
    navigate("/app", { replace: true });
  };

  const showLandingHandoff = fromLandingPreview && hasPendingLandingChat();

  const stepTitle = step === 1 ? "Create your account" : "Company details";
  const stepSubtitle =
    step === 1
      ? showLandingHandoff
        ? "Create an account to save your homepage preview and keep working in the workspace."
        : "Free for academic use. No credit card required."
      : "Tell us about your organisation so we can tailor your workspace.";

  return (
    <div className="min-h-screen flex bg-background">
      <div className="relative hidden lg:flex lg:w-[44%] flex-col justify-between overflow-hidden border-r border-border bg-sidebar px-12 py-12">
        <div className="absolute inset-0 -z-10 bg-gradient-hero" />
        <div className="absolute inset-0 -z-10 bg-dot-grid opacity-40" />
        <div className="absolute inset-x-0 top-0 -z-10 h-40 bg-gradient-to-b from-background/30 to-transparent" />

        <Link to="/" className="flex items-center gap-2.5">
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
              Plan faster.
              <br />
              <span className="text-gradient">Ship smarter.</span>
            </h2>
            <p className="text-sm text-muted-foreground max-w-md">
              Create tasks, milestones, and timelines from plain English — with reviewable AI actions so you stay in control.
            </p>
          </div>

          <div className="grid gap-2 max-w-md">
            {PERKS.map((p) => (
              <div key={p} className="flex items-start gap-3 rounded-xl border border-border/60 bg-background/35 px-4 py-3 backdrop-blur-sm">
                <div className="mt-0.5 flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div className="text-sm text-foreground/90 leading-relaxed">{p}</div>
              </div>
            ))}
          </div>

          <div className="max-w-md rounded-2xl border border-border/60 bg-background/35 p-4 backdrop-blur-sm">
            <div className="flex items-center justify-between">
              <div className="text-xs font-medium text-muted-foreground">Preview</div>
              <div className="inline-flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-success" />
                Live demo
              </div>
            </div>
            <div className="mt-3 space-y-2">
              <div className="rounded-xl bg-card/70 border border-border/60 px-3 py-2 text-xs text-muted-foreground">
                “Create a 2‑week sprint plan for my capstone project.”
              </div>
              <div className="rounded-xl bg-card/70 border border-border/60 px-3 py-2 text-xs text-muted-foreground">
                ✅ 5 tasks • 2 milestones • timeline generated
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground">© 2026 ProjectAI · All rights reserved.</p>
      </div>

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

          <div className="mb-4 flex gap-2">
            <div
              className={cn("h-1 flex-1 rounded-full transition-colors", step >= 1 ? "bg-primary" : "bg-muted")}
              aria-hidden
            />
            <div
              className={cn("h-1 flex-1 rounded-full transition-colors", step >= 2 ? "bg-primary" : "bg-muted")}
              aria-hidden
            />
          </div>
          <p className="text-[11px] font-medium text-muted-foreground mb-1.5">
            Step {step} of 2 · {step === 1 ? "Your profile" : "Organisation"}
          </p>

          <h1 className="font-heading text-heading-lg mb-1.5">{stepTitle}</h1>
          <p className="text-sm text-muted-foreground mb-5">{stepSubtitle}</p>

          {showLandingHandoff && (
            <div className="mb-6 rounded-xl border border-primary/20 bg-primary/5 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">Preview chat queued.</span> We’ll open it after you create your
              account.
            </div>
          )}

          <Button variant="outline" className="w-full mb-5 h-11 gap-2" type="button" disabled={step !== 1}>
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
              <path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
              <path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
              <path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
            </svg>
            Continue with Google
          </Button>

          <div className={cn("relative my-5", step !== 1 && "opacity-40 pointer-events-none")}>
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t border-border/70" />
            </div>
            <div className="relative flex justify-center">
              <span className="bg-background px-3 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                or
              </span>
            </div>
          </div>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            {step === 1 ? (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="name" className="text-xs font-medium">Full name</Label>
                  <Input id="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
                </div>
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
                  <Label htmlFor="password" className="text-xs font-medium">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                </div>
                <Button
                  type="submit"
                  className="w-full h-11 gap-1.5 bg-gradient-primary text-primary-foreground hover:opacity-90"
                  disabled={loading}
                >
                  Next
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="org-name" className="text-xs font-medium">Organisation name</Label>
                  <Input
                    id="org-name"
                    placeholder="Acme Student Guild"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    autoComplete="organization"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="established-year" className="text-xs font-medium">Year established</Label>
                  <Input
                    id="established-year"
                    type="number"
                    inputMode="numeric"
                    min={1800}
                    max={new Date().getFullYear()}
                    placeholder={String(new Date().getFullYear())}
                    value={establishedYear}
                    onChange={(e) => setEstablishedYear(e.target.value)}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="phone" className="text-xs font-medium">Contact number</Label>
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="+1 555 010 2030"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      autoComplete="tel"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="whatsapp" className="text-xs font-medium">WhatsApp</Label>
                    <Input
                      id="whatsapp"
                      type="tel"
                      placeholder="Same or other number"
                      value={whatsapp}
                      onChange={(e) => setWhatsapp(e.target.value)}
                      autoComplete="tel"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="address" className="text-xs font-medium">Address</Label>
                  <Textarea
                    id="address"
                    placeholder="Street, city, region"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    rows={3}
                    className="min-h-[88px] resize-y"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="logo" className="text-xs font-medium">Logo</Label>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                    {logoPreview ? (
                      <img src={logoPreview} alt="" className="h-16 w-16 shrink-0 rounded-xl border border-border object-cover" />
                    ) : null}
                    <Input
                      id="logo"
                      type="file"
                      accept="image/*"
                      className="cursor-pointer text-xs file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-xs file:font-medium"
                      onChange={(e) => onLogoFile(e.target.files?.[0])}
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">Optional. PNG or JPG, max 2 MB.</p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row sm:flex-row-reverse">
                  <Button
                    type="submit"
                    className="w-full h-11 gap-1.5 bg-gradient-primary text-primary-foreground hover:opacity-90 sm:flex-1"
                    disabled={loading}
                  >
                    {loading ? "Creating account…" : "Create account"}
                    {!loading && <ArrowRight className="h-3.5 w-3.5" />}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full h-11 sm:flex-1"
                    disabled={loading}
                    onClick={() => setStep(1)}
                  >
                    <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                    Back
                  </Button>
                </div>
              </>
            )}
          </form>

          <p className="mt-4 text-[11px] text-muted-foreground">
            By creating an account you agree to our{" "}
            <Link to="/terms" className="text-foreground/90 hover:underline underline-offset-4">
              Terms
            </Link>{" "}
            and{" "}
            <Link to="/privacy" className="text-foreground/90 hover:underline underline-offset-4">
              Privacy Policy
            </Link>
            .
          </p>

          <p className="mt-6 text-center text-xs text-muted-foreground">
            Already have an account?{" "}
            <Link to="/auth/login" state={location.state} className="text-foreground font-medium hover:underline underline-offset-4">
              Sign in
            </Link>
          </p>
        </motion.div>
      </div>
    </div>
  );
}
