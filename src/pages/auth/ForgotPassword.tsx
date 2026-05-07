import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sparkles, ArrowLeft, CheckCircle2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) {
      toast({ title: "Enter your email", variant: "destructive" });
      return;
    }
    await new Promise((r) => setTimeout(r, 600));
    setSent(true);
    toast({ title: "Reset link sent" });
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-background">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="w-full max-w-sm"
      >
        <Link to="/" className="inline-flex items-center gap-2 mb-10">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-primary">
            <Sparkles className="h-3.5 w-3.5 text-primary-foreground" />
          </div>
          <span className="font-heading text-sm font-semibold">ProjectAI</span>
        </Link>

        <h1 className="font-heading text-heading-lg mb-1.5">Reset your password</h1>
        <p className="text-sm text-muted-foreground mb-8">
          {sent
            ? "Check your inbox — a secure reset link is on its way."
            : "Enter the email associated with your account and we'll send you a reset link."}
        </p>

        {sent ? (
          <div className="rounded-lg border border-success/30 bg-success/5 p-4 flex items-start gap-3">
            <CheckCircle2 className="h-4 w-4 text-success mt-0.5 shrink-0" />
            <div className="text-sm">
              <p className="font-medium">Email sent</p>
              <p className="text-muted-foreground mt-0.5">
                If <span className="font-mono text-foreground">{email}</span> matches an account, you'll receive a reset link shortly.
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-medium">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@company.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full h-10">
              Send reset link
            </Button>
          </form>
        )}

        <Link to="/auth/login" className="mt-7 inline-flex items-center text-xs text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="mr-1.5 h-3 w-3" /> Back to sign in
        </Link>
      </motion.div>
    </div>
  );
}
