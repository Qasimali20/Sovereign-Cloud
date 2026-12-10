import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";

import { tokenStore } from "./api/client";
import { useMe } from "./api/hooks";
import { BrandedLoader } from "./components/BrandedLoader";
import { ConsoleLayout } from "./components/ConsoleLayout";
import { ForcedPasswordChange } from "./components/Password";
import { PageHeader } from "./components/ui";
import { AcceptInvite } from "./pages/AcceptInvite";
import { Account } from "./pages/Account";
import { AdminOrders } from "./pages/AdminOrders";
import { Billing } from "./pages/Billing";
import { BillingSettings } from "./pages/BillingSettings";
import { Customers } from "./pages/Customers";
import {
  DatabaseCreate,
  DatabaseDetail,
  DatabaseList,
  VectorDatabaseCreate,
  VectorDatabaseDetail,
  VectorDatabaseList,
} from "./pages/Databases";
import { Home } from "./pages/Home";
import { LlmCreate, LlmDetail, LlmList } from "./pages/Llm";
import { Login } from "./pages/Login";
import { Organisation } from "./pages/Organisation";
import { ForgotPassword, ResetPassword } from "./pages/PasswordReset";
import { Payments } from "./pages/Payments";
import { AllProducts, ProductPage } from "./pages/Products";
import { Signup } from "./pages/Signup";
import { VerifyEmail } from "./pages/VerifyEmail";
import { VmCreate, VmDetail, VmList } from "./pages/Vms";
import { ProjectProvider } from "./project";

// The public marketing pages embed large static markup; load them only when their route is visited,
// so they stay out of the console bundle.
const Landing = lazy(() => import("./pages/Landing"));
const Pricing = lazy(() => import("./pages/Pricing"));

function SignedIn() {
  const { data: me } = useMe();
  // A password chosen by an administrator must be replaced before anything else is shown.
  if (!me) return <BrandedLoader variant="fullscreen" message="Loading your console…" />;
  if (me.must_change_password) return <ForcedPasswordChange onDone={() => window.location.assign("/")} />;
  return (
    <ProjectProvider>
      <ConsoleLayout />
    </ProjectProvider>
  );
}

function Console() {
  const location = useLocation();
  if (!tokenStore.get()) {
    // The homepage is public — anonymous visitors see the marketing landing page; every other console
    // route sends them to sign in.
    return location.pathname === "/" ? <Landing /> : <Navigate to="/login" replace />;
  }
  return <SignedIn />;
}

/** Pages used to open at the previous page's scroll position; reset to the top on every route change. */
function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export function App() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={null}>
      <Routes>
      <Route path="/login" element={tokenStore.get() ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/signup" element={tokenStore.get() ? <Navigate to="/" replace /> : <Signup />} />
      <Route path="/pricing" element={<Pricing />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route path="/accept-invite" element={<AcceptInvite />} />
      <Route path="/forgot-password" element={tokenStore.get() ? <Navigate to="/" replace /> : <ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route element={<Console />}>
        <Route index element={<Home />} />
        <Route path="products" element={<AllProducts />} />
        <Route path="products/:slug" element={<ProductPage />} />
        <Route path="account" element={<Account />} />
        <Route path="billing" element={<Billing />} />
        <Route path="organisation" element={<Organisation />} />
        <Route path="payments" element={<Payments />} />
        <Route path="orders" element={<AdminOrders />} />
        <Route path="billing-settings" element={<BillingSettings />} />
        <Route path="customers" element={<Customers />} />
        <Route path="vms" element={<VmList />} />
        <Route path="vms/new" element={<VmCreate />} />
        <Route path="vms/:id" element={<VmDetail />} />
        <Route path="databases" element={<DatabaseList />} />
        <Route path="databases/new" element={<DatabaseCreate />} />
        <Route path="databases/:id" element={<DatabaseDetail />} />
        <Route path="vector-databases" element={<VectorDatabaseList />} />
        <Route path="vector-databases/new" element={<VectorDatabaseCreate />} />
        <Route path="vector-databases/:id" element={<VectorDatabaseDetail />} />
        <Route path="llm" element={<LlmList />} />
        <Route path="llm/new" element={<LlmCreate />} />
        <Route path="llm/:id" element={<LlmDetail />} />
        <Route path="*" element={<PageHeader title="Page not found" subtitle="Check the address, or use the menu." />} />
      </Route>
      </Routes>
      </Suspense>
    </>
  );
}
