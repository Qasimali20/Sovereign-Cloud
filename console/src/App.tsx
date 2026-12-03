import { Navigate, Route, Routes } from "react-router-dom";

import { tokenStore } from "./api/client";
import { ConsoleLayout } from "./components/ConsoleLayout";
import { PageHeader } from "./components/ui";
import { Billing } from "./pages/Billing";
import { DatabaseCreate, DatabaseDetail, DatabaseList } from "./pages/Databases";
import { Home } from "./pages/Home";
import { LlmCreate, LlmDetail, LlmList } from "./pages/Llm";
import { Login } from "./pages/Login";
import { AllProducts, ProductPage } from "./pages/Products";
import { VmCreate, VmDetail, VmList } from "./pages/Vms";
import { ProjectProvider } from "./project";

function Console() {
  if (!tokenStore.get()) return <Navigate to="/login" replace />;
  return (
    <ProjectProvider>
      <ConsoleLayout />
    </ProjectProvider>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={tokenStore.get() ? <Navigate to="/" replace /> : <Login />} />
      <Route element={<Console />}>
        <Route index element={<Home />} />
        <Route path="products" element={<AllProducts />} />
        <Route path="products/:slug" element={<ProductPage />} />
        <Route path="billing" element={<Billing />} />
        <Route path="vms" element={<VmList />} />
        <Route path="vms/new" element={<VmCreate />} />
        <Route path="vms/:id" element={<VmDetail />} />
        <Route path="databases" element={<DatabaseList />} />
        <Route path="databases/new" element={<DatabaseCreate />} />
        <Route path="databases/:id" element={<DatabaseDetail />} />
        <Route path="llm" element={<LlmList />} />
        <Route path="llm/new" element={<LlmCreate />} />
        <Route path="llm/:id" element={<LlmDetail />} />
        <Route path="*" element={<PageHeader title="Page not found" subtitle="Check the address, or use the menu." />} />
      </Route>
    </Routes>
  );
}
