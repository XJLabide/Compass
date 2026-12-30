"use client";

import { useEffect, useState } from "react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface MonthPickerProps {
  id: string;
  value: string;
  maxMonth: string;
  ariaLabel: string;
  onChange: (month: string) => void;
}

export default function MonthPicker({ id, value, maxMonth, ariaLabel, onChange }: MonthPickerProps) {
  const [supportsNativeMonth, setSupportsNativeMonth] = useState(false);

  useEffect(() => {
    const probe = document.createElement("input");
    probe.setAttribute("type", "month");
    setSupportsNativeMonth(probe.type === "month");
  }, []);

  if (supportsNativeMonth) {
    return (
      <input
        id={id}
        type="month"
        value={value}
        max={maxMonth}
        onChange={(event) => onChange(event.target.value)}
        aria-label={ariaLabel}
        className="min-w-0 flex-1 -my-px h-11 bg-transparent text-base text-neutral-100 focus:outline-none md:text-sm [color-scheme:dark]"
      />
    );
  }

  const [yearText, monthText] = value.split("-");
  const selectedYear = Number(yearText) || Number(maxMonth.slice(0, 4));
  const selectedMonth = Number(monthText) || 1;
  const maxYear = Number(maxMonth.slice(0, 4));
  const maxMonthNumber = Number(maxMonth.slice(5, 7));
  const firstYear = Math.min(1900, selectedYear);
  const years = Array.from({ length: maxYear - firstYear + 1 }, (_, index) => String(maxYear - index));

  const changeYear = (nextYearText: string) => {
    const nextYear = Number(nextYearText);
    const allowedMaxMonth = nextYear === maxYear ? maxMonthNumber : 12;
    const nextMonth = Math.min(selectedMonth, allowedMaxMonth);
    onChange(`${nextYearText}-${String(nextMonth).padStart(2, "0")}`);
  };

  return (
    <div role="group" aria-label={ariaLabel} className="flex min-w-0 flex-1 items-center gap-1">
      <select
        id={`${id}-month`}
        value={String(selectedMonth).padStart(2, "0")}
        onChange={(event) => onChange(`${yearText}-${event.target.value}`)}
        aria-label={`${ariaLabel} month`}
        className="min-w-0 flex-1 -my-px h-11 bg-transparent text-base text-neutral-100 focus:outline-none md:text-sm [color-scheme:dark]"
      >
        {MONTHS.map((label, index) => {
          const monthNumber = index + 1;
          const disabled = selectedYear === maxYear && monthNumber > maxMonthNumber;
          return (
            <option key={label} value={String(monthNumber).padStart(2, "0")} disabled={disabled}>
              {label}
            </option>
          );
        })}
      </select>
      <select
        value={yearText}
        onChange={(event) => changeYear(event.target.value)}
        aria-label={`${ariaLabel} year`}
        className="w-16 shrink-0 -my-px h-11 bg-transparent text-base text-neutral-100 focus:outline-none md:text-sm [color-scheme:dark]"
      >
        {years.map((year) => <option key={year} value={year}>{year}</option>)}
      </select>
    </div>
  );
}
