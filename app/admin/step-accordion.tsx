import { ReorderHandle } from "./reorder-handle";
import { useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { fa } from "@/components/store";
import type { Step } from "@/lib/journey";
import type { ProductionStep } from "@/lib/types";
import type { StepRole } from "@/lib/admin-types";
import s from "./journey-editor.module.css";

// Keep the browser's open state attached to each step through reordering.
// Run before rewriting rejectTo indices, while the original references exist.
export function useStepKeys<T>(steps: T[]) {
  const [keys, setKeys] = useState(() => steps.map((_, i) => i));
  const serial = useRef(steps.length);
  function reorder(next: T[]) {
    setKeys(next.map((step) => keys[steps.indexOf(step)] ?? serial.current++));
  }
  return { keys, reorder };
}

export function StepAccordion({
  count,
  move,
  index,
  step,
  roles,
  children,
}: {
  count: number;
  move?: (to: number) => void;
  index: number;
  step: Step | ProductionStep;
  roles: StepRole[];
  children: ReactNode;
}) {
  const role = (key?: string) =>
    roles.find((r) => r.key === key)?.name ??
    (key ? "نقش تعیین‌شده" : "مدیران مجاز");
  const owner = !("actor" in step)
    ? role(step.roleKey)
    : step.action === "payment"
      ? "مشتری · تأیید درگاه"
      : step.artwork
        ? "مشتری · تولید و طراحی"
        : step.actor === "customer"
          ? "مشتری · تأیید " + role(step.roleKey)
          : role(step.roleKey);
  return (
    <details className={"definition " + s.accordion}>
      <summary className="feature-summary">
        {move && (
          <ReorderHandle
            label={step.title.trim() || "مرحله " + fa(index + 1)}
            count={count}
            index={index}
            move={move}
          />
        )}
        <span className={s.number}>{fa(index + 1)}</span>
        <b>
          {step.title.trim() || "مرحله جدید"}
          <small>{owner}</small>
        </b>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div
        className="feature-body"
        tabIndex={-1}
        data-focus={"action" in step && step.action ? index : undefined}
      >
        {children}
      </div>
    </details>
  );
}
