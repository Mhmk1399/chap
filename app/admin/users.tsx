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
  mergePermissions,
  type RoleInfo,
  type Area,
  type Level,
  type ManagedUser,
  type Permissions,
} from "@/lib/admin-types";

const keys = Object.keys(areas) as Area[];
const levels: Record<Level, string> = {
  none: "بدون دسترسی",
  read: "فقط مشاهده",
  write: "مدیریت",
};
const defaults: Permissions = {
  tasks: "none",
  production: "none",
  hero: "none",
  seller: "none",
  dashboard: "none",
  products: "none",
  prices: "none",
  categories: "none",
  orders: "none",
  payments: "none",
  shipments: "none",
  shipping: "none",
};
type Save = (payload: object) => Promise<boolean>;
type Draft = Omit<ManagedUser, "revision"> & { revision?: number };

export function Users({
  users,
  roles,
  save,
}: {
  roles: RoleInfo[];
  users: ManagedUser[];
  save: Save;
}) {
  const [group, editGroup] = useState<Partial<RoleInfo> | null>(null);
  const [query, search] = useState("");
  const [filter, select] = useState("");
  const names = new Map([
    ["user", "مشتری"],
    ["admin", "مدیر اختصاصی"],
    ...roles.map((r) => [r.key, r.name] as [string, string]),
  ]);

  const [draft, setDraft] = useState<Draft | null>(null);
  if (group)
    return (
      <RoleEditor group={group} save={save} close={() => editGroup(null)} />
    );
  function open(user: Draft | null) {
    setDraft(user);
    window.scrollTo(0, 0);
  }
  if (draft)
    return (
      <EditUser
        roles={roles}
        initial={draft}
        save={save}
        close={() => open(null)}
      />
    );
  return (
    <>
      <div className="panel">
        <div className="bar">
          <h2>نقش‌های مشترک</h2>
          <button className="primary" onClick={() => editGroup({})}>
            افزودن نقش
          </button>
        </div>
        <p className="owner-note">
          تغییر مجوزهای نقش برای همه کاربران آن اعمال می‌شود.
        </p>
        {roles.map((r) => {
          const count = users.filter(
            (u) => u.role === r.key || u.extraRoles?.includes(r.key),
          ).length;
          return (
            <div key={r.key} className="staff-row">
              <strong>{r.name}</strong>
              <p>{count.toLocaleString("fa-IR")} کاربر</p>
              <div className="actions">
                <button onClick={() => editGroup(r)}>ویرایش نقش</button>
                <button
                  disabled={count > 0}
                  onClick={() => {
                    if (confirm("نقش «" + r.name + "» حذف شود؟"))
                      save({
                        action: "deleteRole",
                        key: r.key,
                        revision: r.revision,
                      });
                  }}
                >
                  حذف نقش
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="panel">
        <div className="bar">
          <h2>کاربران فروشگاه</h2>
          <button
            className="primary"
            onClick={() =>
              open({
                name: "",
                role: "admin",
                username: "",
                active: true,
                permissions: defaults,
              })
            }
          >
            <UserRoundPlus />
            افزودن کاربر
          </button>
        </div>
        <p className="owner-note">
          <ShieldCheck />
          فقط مدیر اصلی می‌تواند حساب بسازد و دسترسی‌ها را تغییر دهد.
        </p>
        {!users.length && <p className="empty">هنوز کاربری اضافه نکرده‌اید.</p>}
        <div className="form-grid">
          <input
            aria-label="جستجوی کاربران"
            placeholder="نام، موبایل یا نام کاربری"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            aria-label="فیلتر نقش"
            value={filter}
            onChange={(e) => select(e.target.value)}
          >
            <option value="">همه نقش‌ها</option>
            {Array.from(names, ([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        {users
          .filter(
            (u) =>
              (!filter ||
                u.role === filter ||
                u.extraRoles?.includes(filter)) &&
              (u.name + " " + u.username).includes(query.trim()),
          )
          .map((user) => {
            const groups = [user.role, ...(user.extraRoles ?? [])];
            const grants = mergePermissions([
              user.permissions ?? defaults,
              ...roles
                .filter((r) => groups.includes(r.key))
                .map((r) => r.permissions),
            ]);
            const summary = keys
              .filter((k) => grants[k] && grants[k] !== "none")
              .map((k) => areas[k] + " (" + levels[grants[k]] + ")")
              .join("، ");
            return (
              <div className="staff-row" key={user.username}>
                <div>
                  <strong>{user.name}</strong>
                  <small>
                    <bdi>{user.username}</bdi>
                  </small>
                </div>
                <p>
                  <b>{groups.map((k) => names.get(k)).join("، ")}</b> {summary}
                </p>
                <div className="actions">
                  <button
                    className="pill"
                    aria-label={"وضعیت " + user.username}
                    aria-pressed={user.active}
                    onClick={() => {
                      if (
                        !user.active ||
                        confirm(
                          "این کاربر بلافاصله از پنل خارج می‌شود. حساب غیرفعال شود؟",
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
                  {!user.phone && (
                    <button
                      aria-label={"حذف " + user.username}
                      onClick={() => {
                        if (
                          confirm(
                            "حساب «" + user.name + "» برای همیشه حذف شود؟",
                          )
                        )
                          save({
                            action: "deleteUser",
                            username: user.username,
                            revision: user.revision,
                          });
                      }}
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
      </div>
    </>
  );
}

function EditUser({
  roles,
  initial,
  close,
  save,
}: {
  roles: RoleInfo[];
  initial: Draft;
  close: () => void;
  save: Save;
}) {
  const [permissions, set] = useState({ ...defaults, ...initial.permissions });
  const [role, choose] = useState(initial.role);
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
          role,
          extraRoles: form.getAll("extraRoles"),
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
          <h2>{editing ? "ویرایش کاربر" : "افزودن کاربر"}</h2>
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
            نام کاربری یا شماره موبایل
            <input
              dir="ltr"
              name="username"
              required
              autoCapitalize="none"
              autoComplete="off"
              readOnly={editing}
              pattern={"09[0-9]{9}|[a-z][a-z0-9_\\-]{2,31}"}
              maxLength={32}
              defaultValue={initial.username}
            />
            <small>
              {editing
                ? "نام کاربری ثابت است."
                : "شماره موبایل برای خرید و مدیریت، یا نام کاربری انگلیسی برای دسترسی مدیریتی"}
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
          <label>
            نقش کاربر
            <select value={role} onChange={(e) => choose(e.target.value)}>
              {(!editing || initial.phone) && (
                <option value="user">مشتری</option>
              )}
              <option value="admin">مدیر اختصاصی</option>
              {roles.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="actions">
            <input
              type="checkbox"
              name="active"
              defaultChecked={initial.active}
            />
            حساب فعال باشد
          </label>
        </div>
        {role !== "user" && roles.some((r) => r.key !== role) && (
          <fieldset>
            <legend>نقش‌های تکمیلی</legend>
            <small>
              بالاترین سطح دسترسی نقش‌های انتخاب‌شده برای هر بخش اعمال می‌شود.
            </small>
            {roles
              .filter((r) => r.key !== role)
              .map((r) => (
                <label key={r.key} className="actions">
                  <input
                    type="checkbox"
                    name="extraRoles"
                    value={r.key}
                    defaultChecked={initial.extraRoles?.includes(r.key)}
                  />
                  {r.name}
                </label>
              ))}
          </fieldset>
        )}
        {editing && (
          <small>پس از ذخیره، این کاربر باید دوباره وارد پنل شود.</small>
        )}
      </div>
      {role === "admin" && <Matrix permissions={permissions} set={set} />}
      <div className="panel staff-save">
        <div className="actions">
          <button className="primary">ذخیره کاربر</button>
          <button type="button" onClick={close}>
            انصراف
          </button>
        </div>
      </div>
    </form>
  );
}

function Matrix({
  permissions,
  set,
}: {
  permissions: Permissions;
  set: (p: Permissions) => void;
}) {
  return (
    <div className="panel permission-panel">
      <h2>سطح دسترسی هر بخش</h2>
      <p>
        وضعیت کارها برای همه اعضای تیم قابل مشاهده است. برای شروع و تکمیل مراحل
        نقش، مجوز مدیریت کارتابل یا بخش مربوط را بدهید.
      </p>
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
              .filter((l) =>
                k === "tasks"
                  ? l !== "none"
                  : l !== "write" || k !== "dashboard",
              )
              .map((l) => (
                <label key={l}>
                  <input
                    type="radio"
                    name={k}
                    value={l}
                    checked={
                      k === "tasks" && permissions[k] === "none"
                        ? l === "read"
                        : permissions[k] === l
                    }
                    onChange={() => set({ ...permissions, [k]: l })}
                  />
                  {levels[l]}
                </label>
              ))}
          </div>
        </div>
      ))}
      <small>
        افزودن و حذف محصول یا تغییر ویژگی‌ها به سطح مدیریت در هر دو بخش محصولات
        و قیمت‌ها نیاز دارد. مبلغ سفارش در بخش سفارش‌ها دیده می‌شود.
      </small>
    </div>
  );
}
function RoleEditor({
  group,
  save,
  close,
}: {
  group: Partial<RoleInfo>;
  save: Save;
  close: () => void;
}) {
  const [permissions, set] = useState({ ...defaults, ...group.permissions });
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          await save({
            ...group,
            action: "saveRole",
            name: new FormData(e.currentTarget).get("name"),
            permissions,
          })
        )
          close();
      }}
    >
      <div className="panel">
        <div className="bar">
          <h2>{group.key ? "ویرایش نقش" : "افزودن نقش"}</h2>
          <button type="button" onClick={close}>
            بازگشت
          </button>
        </div>
        <label>
          نام نقش
          <input
            name="name"
            required
            maxLength={80}
            placeholder="مثلاً مسئول چاپ"
            defaultValue={group.name}
          />
        </label>
      </div>
      <Matrix permissions={permissions} set={set} />
      <div className="panel staff-save">
        <button className="primary">ذخیره نقش</button>
      </div>
    </form>
  );
}
