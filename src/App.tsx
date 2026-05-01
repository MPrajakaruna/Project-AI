import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { ThemeProvider } from "@/components/layout/ThemeProvider";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { AppShell } from "@/components/layout/AppShell";
import { lazy, Suspense } from "react";

const Landing = lazy(() => import("./pages/Landing"));
const Login = lazy(() => import("./pages/auth/Login"));
const Register = lazy(() => import("./pages/auth/Register"));
const ForgotPassword = lazy(() => import("./pages/auth/ForgotPassword"));
const Home = lazy(() => import("./pages/app/Home"));
const Dashboard = lazy(() => import("./pages/app/Dashboard"));
const Projects = lazy(() => import("./pages/app/Projects"));
const ProjectDetail = lazy(() => import("./pages/app/ProjectDetail"));
const Tasks = lazy(() => import("./pages/app/Tasks"));
const Gantt = lazy(() => import("./pages/app/Gantt"));
const Settings = lazy(() => import("./pages/app/Settings"));
const Help = lazy(() => import("./pages/app/Help"));
const Employees = lazy(() => import("./pages/app/Employees"));
const EmployeeDetail = lazy(() => import("./pages/app/EmployeeDetail"));
const EmployeePayments = lazy(() => import("./pages/app/EmployeePayments"));
const Payments = lazy(() => import("./pages/app/Payments"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

function PageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" />
    </div>
  );
}

const App = () => (
  <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter
          future={{
            v7_startTransition: true,
            v7_relativeSplatPath: true,
          }}
        >
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/features" element={<Landing />} />
              <Route path="/pricing" element={<Landing />} />
              <Route path="/about" element={<Landing />} />
              <Route path="/contact" element={<Landing />} />
              <Route path="/privacy" element={<Landing />} />
              <Route path="/terms" element={<Landing />} />
              <Route path="/auth/login" element={<Login />} />
              <Route path="/auth/register" element={<Register />} />
              <Route path="/auth/forgot-password" element={<ForgotPassword />} />
              {/* Home: standalone, lives outside the workspace shell */}
              <Route path="/app" element={<ProtectedRoute><Home /></ProtectedRoute>} />
              <Route path="/app/chat" element={<ProtectedRoute><Home /></ProtectedRoute>} />

              {/* Workspace: everything below is wrapped by the AppShell sidebar */}
              <Route element={<ProtectedRoute><AppShell /></ProtectedRoute>}>
                <Route path="/app/dashboard" element={<Dashboard />} />
                <Route path="/app/projects" element={<Projects />} />
                <Route path="/app/projects/:projectId" element={<ProjectDetail />} />
                <Route path="/app/tasks" element={<Tasks />} />
                <Route path="/app/gantt" element={<Gantt />} />
                <Route path="/app/employees" element={<Employees />} />
                <Route path="/app/employees/:employeeId" element={<EmployeeDetail />} />
                <Route path="/app/employee-payments" element={<EmployeePayments />} />
                <Route path="/app/payments" element={<Payments />} />
                <Route path="/app/settings" element={<Settings />} />
                <Route path="/app/help" element={<Help />} />
              </Route>
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
