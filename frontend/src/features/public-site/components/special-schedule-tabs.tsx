"use client";

import { useState, type ReactNode } from "react";

type ScheduleService = "cabs" | "goods-transport" | "packers-movers";

const SERVICE_LABEL: Record<ScheduleService, string> = {
  cabs: "Book a cab",
  "goods-transport": "Find transport",
  "packers-movers": "Book Packers & Movers",
};

export function SpecialScheduleTabs({
  service,
  serviceContent,
  scheduleContent,
  extraTab,
}: {
  service: ScheduleService;
  serviceContent: ReactNode;
  scheduleContent: ReactNode;
  extraTab?: { id: string; label: string; content: ReactNode };
}) {
  const [activeTab, setActiveTab] = useState<string>("service");
  const tabs = [
    { id: "service", label: SERVICE_LABEL[service] },
    { id: "schedule", label: "Special Schedule" },
    ...(extraTab ? [{ id: extraTab.id, label: extraTab.label }] : []),
  ];

  return (
    <section className="pt-1">
      <div role="tablist" aria-label={`${SERVICE_LABEL[service]} options`} className="flex gap-2 border-b border-[var(--border)] px-4 md:px-7">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`-mb-px border-b-2 px-3 py-3 text-sm font-semibold transition ${
              activeTab === tab.id
                ? "border-[var(--primary)] text-[var(--primary)]"
                : "border-transparent text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div role="tabpanel">
        {activeTab === "service"
          ? serviceContent
          : extraTab && activeTab === extraTab.id
            ? extraTab.content
            : scheduleContent}
      </div>
    </section>
  );
}
