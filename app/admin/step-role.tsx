import type { StepRole } from "@/lib/admin-types";
export function StepRoleSelect({
  roles,
  value,
  change,
  kind,
  review,
}: {
  roles: StepRole[];
  value?: string;
  change: (roleKey: string) => void;
  kind: "journey" | "production";
  review?: boolean;
}) {
  return (
    <label>
      {review ? "نقش مسئول بررسی و تأیید" : "نقش مسئول انجام مرحله"}
      <select value={value ?? ""} onChange={(e) => change(e.target.value)}>
        <option value="">همه مدیران مجاز این بخش</option>
        {roles.map((r) => (
          <option key={r.key} value={r.key} disabled={!r[kind]}>
            {r.name}
            {!r[kind] ? " (بدون مجوز انجام)" : ""}
          </option>
        ))}
      </select>
      <small>
        کار برای همه تیم دیده می‌شود. فقط نقش مسئول و مدیر اصلی می‌توانند آن را
        شروع کنند.
      </small>
    </label>
  );
}
