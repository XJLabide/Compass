"use client";

import { useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";

import RoutinesTab from "@/components/todos/RoutinesTab";
import TodosTab from "@/components/todos/TodosTab";
import PageHeader from "@/components/ui/PageHeader";
import PageTabs from "@/components/ui/PageTabs";

type Tab = "todos" | "routines";

const TABS = [
  { id: "todos", label: "Todos" },
  { id: "routines", label: "Routines" },
] as const satisfies readonly { id: Tab; label: string }[];

/**
 * `/todos`: finishable tasks (Todos) and repeated ones (Routines). The active
 * tab is in the URL as `?tab=routines`, so it can be linked to and the back
 * button works.
 */
export default function TodosPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const active: Tab = searchParams.get("tab") === "routines" ? "routines" : "todos";

  const setTab = useCallback(
    (next: Tab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "todos") params.delete("tab");
      else params.set("tab", next);
      const q = params.toString();
      router.replace(q ? `/todos?${q}` : "/todos");
    },
    [router, searchParams],
  );

  return (
    <section className="space-y-3 pb-12">
      <PageHeader title="Todos" />
      <PageTabs label="Todos and routines" tabs={TABS} active={active} onChange={setTab} />
      <div className="pt-1">{active === "todos" ? <TodosTab /> : <RoutinesTab />}</div>
    </section>
  );
}
