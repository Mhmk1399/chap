import { GripVertical } from "lucide-react";
import { useEffect, useRef, type PointerEvent } from "react";
import s from "./reorder-handle.module.css";

export function ReorderHandle({
  index,
  count,
  label,
  move,
}: {
  index: number;
  count: number;
  label: string;
  move: (to: number) => void;
}) {
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), [index, count]);
  if (count < 2) return null;

  function start(e: PointerEvent<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || cancel.current) return;
    const button: HTMLButtonElement = e.currentTarget;
    const item = button.closest("details.definition");
    const parent = item?.parentElement;
    if (!parent || !item) return;
    const rows = Array.from(
      parent.querySelectorAll<HTMLDetailsElement>(
        ":scope > details.definition",
      ),
    );
    if (rows[index] !== item || rows.length !== count) return;
    const id = e.pointerId;
    button.setPointerCapture(id);
    const origin = e.clientY;
    let y = origin,
      x = e.clientX,
      target = index,
      frame = 0,
      active = false;
    const preview = document.createElement("div");
    preview.className = s.preview;
    preview.setAttribute("aria-hidden", "true");
    preview.textContent = label;
    const events = new AbortController();
    const { signal } = events;
    function paint() {
      // Use header positions so expanded forms need not be dragged past their midpoint.
      let next = index;
      for (let i = 0; i < rows.length; i++) {
        const rect = rows[i].firstElementChild!.getBoundingClientRect();
        const center = rect.top + rect.height / 2;
        if (i < index && y < center) {
          next = i;
          break;
        }
        if (i > index && y > center) next = i;
      }
      if (next !== target) {
        rows[target].classList.remove(s.target);
        delete rows[target].dataset.drop;
        target = next;
        if (target !== index) {
          rows[target].classList.add(s.target);
          rows[target].dataset.drop = target < index ? "before" : "after";
        }
      }
      preview.style.left =
        Math.max(8, Math.min(innerWidth - preview.offsetWidth - 8, x + 16)) +
        "px";
      preview.style.top =
        Math.max(8, Math.min(innerHeight - preview.offsetHeight - 8, y - 48)) +
        "px";
    }
    function tick() {
      const speed =
        y < 95
          ? -Math.min(18, (95 - y) / 4)
          : y > innerHeight - 100
            ? Math.min(18, (y - innerHeight + 100) / 4)
            : 0;
      if (speed) window.scrollBy(0, speed);
      paint();
      frame = requestAnimationFrame(tick);
    }
    function cleanup() {
      events.abort();
      cancelAnimationFrame(frame);
      cancel.current = null;
      preview.remove();
      item?.classList.remove(s.dragging);
      rows[target].classList.remove(s.target);
      delete rows[target].dataset.drop;
      if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
    }
    cancel.current = cleanup;
    button.addEventListener(
      "pointermove",
      (ev) => {
        if (ev.pointerId !== id) return;
        y = ev.clientY;
        x = ev.clientX;
        if (!active && Math.abs(y - origin) >= 5) {
          active = true;
          document.body.appendChild(preview);
          item.classList.add(s.dragging);
          tick();
        }
      },
      { signal },
    );
    button.addEventListener(
      "pointerup",
      (ev) => {
        if (ev.pointerId !== id) return;
        if (active) {
          y = ev.clientY;
          paint();
        }
        cleanup();
        if (target !== index) move(target);
      },
      { signal },
    );
    button.addEventListener("lostpointercapture", cleanup, { signal });
    button.addEventListener("pointercancel", cleanup, { signal });
    window.addEventListener("blur", cleanup, { signal });
    window.addEventListener(
      "keydown",
      (ev) => {
        if (ev.key === "Escape") cleanup();
      },
      { signal },
    );
  }
  return (
    <button
      type="button"
      className={s.handle}
      title="برای جابه‌جایی بکشید یا از کلیدهای بالا و پایین استفاده کنید"
      aria-label={"جابه‌جایی " + label}
      aria-keyshortcuts="ArrowUp ArrowDown"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={start}
      onKeyDown={(e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        const to = index + (e.key === "ArrowUp" ? -1 : 1);
        if (to < 0 || to >= count || cancel.current) return;
        const button: HTMLButtonElement = e.currentTarget;
        move(to);
        requestAnimationFrame(() => button.focus());
      }}
    >
      <GripVertical size={19} aria-hidden="true" />
    </button>
  );
}
