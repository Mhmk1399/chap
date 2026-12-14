"use client";
import { useState } from "react";
import {
  ArrowRight,
  UserRoundPlus,
  Pencil,
  Trash2,
  ShieldCheck,
  Eye,
  EyeOff,
} from "lucide-react";
import {
  areas,
  type Area,
  type Level,
  type Staff,
  type Permissions,
} from "@/lib/admin-types";

const keys = Object.keys(areas) as Area[];
const levels: Record<Level, string> = {
  none: "بدون دسترسی",
  read: "فقط مشاهده",
  write: "مدیریت",
};
const defaults: Permissions = {
  dashboard: "none",
  products: "none",
  prices: "none",
  categories: "none",
  orders: "none",
};
type Save = (payload: object) => Promise<boolean>;
type Draft = Omit<Staff, "revision"> & { revision?: number };

export function Users({ users, save }: { users: Staff[]; save: Save }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  function open(user: Draft | null) {
    setDraft(user);
    window.scrollTo(0, 0);
  }
  if (draft)
    return <EditUser initial={draft} save={save} close={() => open(null)} />;
  return (
    <div className="panel">
      <div className="bar">
        <h2>مدیران فروشگاه</h2>
        <button
          className="primary"
          onClick={() =>
            open({
              name: "",
              username: "",
              active: true,
              permissions: defaults,
            })
          }
        >
          <UserRoundPlus />
          افزودن مدیر
        </button>
      </div>
      <p className="owner-note">
        <ShieldCheck />
        فقط مدیر اصلی می‌تواند حساب بسازد و دسترسی‌ها را تغییر دهد.
      </p>
      {!users.length && (
        <p className="empty">هنوز مدیر دیگری اضافه نکرده‌اید.</p>
      )}
      {users.map((user) => {
        const summary = keys
          .filter((k) => user.permissions[k] !== "none")
          .map((k) => areas[k] + " (" + levels[user.permissions[k]] + ")")
          .join("، ");
        return (
          <div className="staff-row" key={user.username}>
            <div>
              <strong>{user.name}</strong>
              <small>
                <bdi>{user.username}</bdi>
              </small>
            </div>
            <p>{summary || "بدون دسترسی به بخش‌ها"}</p>
            <div className="actions">
              <button
                className="pill"
                aria-label={"وضعیت " + user.username}
                aria-pressed={user.active}
                onClick={() => {
                  if (
                    !user.active ||
                    confirm(
                      "این مدیر بلافاصله از پنل خارج می‌شود. حساب غیرفعال شود؟",
                    )
                  )
                    save({
                      action: "saveUser",
                      user: { ...user, active: !user.active },
                    });
                }}
              >
                {user.active ? "فعال" : "غیرفعال"}
              </button>
              <button
                className="plain"
                aria-label={"ویرایش " + user.username}
                onClick={() => open(user)}
              >
                <Pencil />
                ویرایش
              </button>
              <button
                aria-label={"حذف " + user.username}
                onClick={() => {
                  if (confirm("حساب «" + user.name + "» برای همیشه حذف شود؟"))
                    save({
                      action: "deleteUser",
                      username: user.username,
                      revision: user.revision,
                    });
                }}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EditUser({
  initial,
  close,
  save,
}: {
  initial: Draft;
  close: () => void;
  save: Save;
}) {
  const [permissions, set] = useState(initial.permissions);
  const [visible, toggle] = useState(false);
  const editing = initial.revision !== undefined;
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const password = form.get("password");
        const user = {
          ...initial,
          name: String(form.get("name")).trim(),
          username: String(form.get("username")).trim(),
          permissions,
          active: form.has("active"),
          ...(password ? { password } : {}),
        };
        if (await save({ action: "saveUser", user })) close();
      }}
    >
      <div className="panel">
        <div className="bar">
          <h2>{editing ? "ویرایش مدیر" : "افزودن مدیر"}</h2>
          <button type="button" onClick={close}>
            <ArrowRight />
            بازگشت
          </button>
        </div>
        <div className="form-grid">
          <label>
            نام نمایشی
            <input
              required
              name="name"
              autoComplete="off"
              maxLength={80}
              defaultValue={initial.name}
            />
          </label>
          <label>
            نام کاربری
            <input
              dir="ltr"
              name="username"
              required
              autoCapitalize="none"
              autoComplete="off"
              readOnly={editing}
              pattern={"[a-z][a-z0-9_\\-]{2,31}"}
              maxLength={32}
              defaultValue={initial.username}
            />
            <small>
              {editing
                ? "نام کاربری ثابت است."
                : "۳ تا ۳۲ کاراکتر، شروع با حرف کوچک انگلیسی، سپس حروف کوچک، عدد، خط تیره یا زیرخط"}
            </small>
          </label>
          <div>
            <label htmlFor="staff-pass">
              {editing ? "رمز جدید (اختیاری)" : "رمز عبور"}
            </label>
            <div className="password-field">
              <input
                dir="ltr"
                type={visible ? "text" : "password"}
                name="password"
                id="staff-pass"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required={!editing}
              />
              <button
                type="button"
                aria-label={visible ? "پنهان کردن رمز" : "نمایش رمز"}
                onClick={() => toggle(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </button>
            </div>
            <small>
              حداقل ۱۲ کاراکتر
              {editing ? "، برای حفظ رمز فعلی خالی بگذارید." : ""}
            </small>
          </div>
          <label className="actions">
            <input
              type="checkbox"
              name="active"
              defaultChecked={initial.active}
            />
            حساب فعال باشد
          </label>
        </div>
        {editing && (
          <small>پس از ذخیره، این مدیر باید دوباره وارد پنل شود.</small>
        )}
      </div>
      <div className="panel permission-panel">
        <h2>سطح دسترسی هر بخش</h2>
        <p>پیشخوان فقط اطلاعات بخش‌های مجاز را نمایش می‌دهد.</p>
        {keys.map((k) => (
          <div
            role="radiogroup"
            aria-label={areas[k]}
            className="permission"
            key={k}
          >
            <strong>{areas[k]}</strong>
            <div>
              {(Object.keys(levels) as Level[])
                .filter((l) => l !== "write" || k !== "dashboard")
                .map((l) => (
                  <label key={l}>
                    <input
                      type="radio"
                      name={k}
                      value={l}
                      checked={permissions[k] === l}
                      onChange={() => set({ ...permissions, [k]: l })}
                    />
                    {levels[l]}
                  </label>
                ))}
            </div>
          </div>
        ))}
        <small>
          افزودن و حذف محصول یا تغییر ویژگی‌ها به سطح مدیریت در هر دو بخش
          محصولات و قیمت‌ها نیاز دارد. مبلغ سفارش در بخش سفارش‌ها دیده می‌شود.
        </small>
      </div>
      <div className="panel staff-save">
        <div className="actions">
          <button className="primary">ذخیره مدیر</button>
          <button type="button" onClick={close}>
            انصراف
          </button>
        </div>
      </div>
    </form>
  );
}
