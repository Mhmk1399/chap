import { useEffect, useState } from "react";
import { ArrowUp, ArrowDown, Trash2 } from "lucide-react";
import {
  defaultCopy,
  heroLimit,
  heroSrc,
  maxSlides,
  validHeroLink,
  type Slide,
} from "@/lib/hero";
import s from "./shipping.module.css";
import styles from "./hero.module.css";
type Draft = Slide & { file?: File };
type State = { slides: Draft[]; revision: number };
const accept = "image/jpeg,image/png,image/webp";
function Thumbnail({ slide }: { slide: Draft }) {
  const [src, set] = useState("");
  useEffect(() => {
    if (!slide.file) return;
    const url = URL.createObjectURL(slide.file);
    set(url);
    return () => URL.revokeObjectURL(url);
  }, [slide.file]);
  return (
    <div className={styles.preview}>
      <img
        src={slide.file ? src || undefined : heroSrc(slide.id)}
        alt={slide.alt || "پیش‌نمایش پوستر"}
      />
    </div>
  );
}
export function HeroEditor() {
  const [data, set] = useState<State>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [saved, done] = useState(false);
  useEffect(() => {
    fetch("/api/hero", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        set(await r.json());
      })
      .catch(() => fail("دریافت تنظیمات ممکن نشد. صفحه را تازه‌سازی کنید."));
  }, []);
  if (!data)
    return (
      <section className="panel">{error || "در حال دریافت تنظیمات…"}</section>
    );
  const { slides, revision } = data;
  function edit(next: Draft[]) {
    done(false);
    fail("");
    set({ revision, slides: next });
  }
  function patch(i: number, values: Partial<Draft>) {
    edit(slides.map((s, n) => (n === i ? { ...s, ...values } : s)));
  }
  function move(i: number, to: number) {
    const next = slides.slice();
    next.splice(to, 0, ...next.splice(i, 1));
    edit(next);
  }
  function upload(input: HTMLInputElement, index?: number) {
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length) return;
    done(false);
    if (index === undefined && files.length + slides.length > maxSlides)
      return fail("حداکثر ۱۰ پوستر انتخاب کنید.");
    if (
      files.some(
        (f) => !accept.split(",").includes(f.type) || f.size > heroLimit,
      )
    )
      return fail("هر تصویر باید JPG، PNG یا WebP و حداکثر ۵ مگابایت باشد.");
    if (index !== undefined) return patch(index, { file: files[0] });
    edit([
      ...slides,
      ...files.map((file) => ({
        ...defaultCopy,
        id: crypto.randomUUID(),
        file,
        alt: "",
        href: "",
      })),
    ]);
  }
  async function submit() {
    if (busy) return;
    if (!slides.length && !confirm("همه پوسترها حذف و طرح پیش‌فرض فعال شود؟"))
      return;
    const body = new FormData();
    body.set("revision", String(revision));
    body.set(
      "slides",
      JSON.stringify(slides.map(({ file, ...slide }) => slide)),
    );
    for (const [i, slide] of slides.entries()) {
      if (!validHeroLink(slide.href.trim()))
        return fail(
          "لینک پوستر " +
            (i + 1) +
            " معتبر نیست. از / یا # یا https:// استفاده کنید.",
        );
      if (!slide.title.trim())
        return fail("عنوان اسلاید " + (i + 1) + " را وارد کنید.");
      if (
        !validHeroLink(slide.buttonHref.trim()) ||
        !!slide.buttonHref.trim() !== !!slide.buttonText.trim()
      )
        return fail(
          "متن و لینک دکمه اسلاید " +
            (i + 1) +
            " را با هم وارد یا هر دو را پاک کنید.",
        );
      if (slide.file) body.set("file" + i, slide.file);
    }
    wait(true);
    fail("");
    done(false);
    try {
      const r = await fetch("/api/admin/hero", {
        method: "POST",
        headers: { "X-Hero-Editor": "1" },
        body,
      });
      const result = await r.json();
      if (!r.ok) throw new Error(result.error);
      set(result);
      done(true);
    } catch (e) {
      fail(e instanceof Error ? e.message : "ذخیره انجام نشد.");
    } finally {
      wait(false);
    }
  }
  return (
    <form
      className={"panel " + s.editor}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h2>اسلایدر صفحه اصلی</h2>
      <p>
        پوسترها به ترتیب زیر نمایش داده می‌شوند. برای جابه‌جایی از فلش‌ها
        استفاده کنید. با حذف همه و ذخیره، طرح پیش‌فرض برمی‌گردد.
      </p>
      <fieldset disabled={busy} className={styles.list}>
        <label>
          افزودن پوسترها ({slides.length.toLocaleString("fa-IR")} از ۱۰)
          <input
            className={styles.file}
            type="file"
            multiple
            accept={accept}
            disabled={slides.length >= maxSlides}
            onChange={(e) => upload(e.target)}
          />
        </label>
        <p>
          می‌توانید چند تصویر را هم‌زمان انتخاب کنید. اندازه پیشنهادی ۱۴۶۰ ×
          ۱۰۰۰ پیکسل، هر فایل تا ۵ مگابایت و مجموع پس از فشرده‌سازی تا ۱۵
          مگابایت.
        </p>
        {slides.map((slide, i) => {
          const n = (i + 1).toLocaleString("fa-IR"),
            href = slide.href.trim();
          return (
            <section className={s.row} key={slide.id}>
              <div className="bar">
                <h3>پوستر {n}</h3>
                <div className="actions">
                  <button
                    type="button"
                    disabled={!i}
                    aria-label={"بالا بردن پوستر " + n}
                    onClick={() => move(i, i - 1)}
                  >
                    <ArrowUp size={18} />
                  </button>
                  <button
                    type="button"
                    disabled={i === slides.length - 1}
                    aria-label={"پایین بردن پوستر " + n}
                    onClick={() => move(i, i + 1)}
                  >
                    <ArrowDown size={18} />
                  </button>
                  <button
                    type="button"
                    aria-label={"حذف پوستر " + n}
                    onClick={() => edit(slides.filter((_, k) => k !== i))}
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>
              <div className={styles.grid}>
                <div>
                  <Thumbnail slide={slide} />
                  <label>
                    تعویض تصویر
                    <input
                      type="file"
                      className={styles.file}
                      accept={accept}
                      onChange={(e) => upload(e.target, i)}
                    />
                  </label>
                  <div
                    className={s.fields}
                    style={{ gridTemplateColumns: "1fr" }}
                  >
                    {" "}
                    <label>
                      لینک پوستر (اختیاری)
                      <input
                        dir="ltr"
                        maxLength={2048}
                        placeholder="/product/card"
                        value={slide.href}
                        onChange={(e) => patch(i, { href: e.target.value })}
                      />
                    </label>
                    {href && validHeroLink(href) ? (
                      <a
                        href={href.startsWith("#") ? "/" + href : href}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        بررسی لینک در صفحه جدید
                      </a>
                    ) : (
                      <small>
                        مثلاً ‎/product/card، ‎#catalog یا https://example.com
                      </small>
                    )}
                    <label>
                      متن جایگزین تصویر
                      <input
                        maxLength={160}
                        value={slide.alt}
                        onChange={(e) => patch(i, { alt: e.target.value })}
                      />
                    </label>
                  </div>{" "}
                </div>
                <div
                  className={s.fields}
                  style={{ gridTemplateColumns: "1fr", alignContent: "center" }}
                >
                  <label>
                    عنوان اسلاید
                    <textarea
                      required
                      rows={2}
                      maxLength={90}
                      value={slide.title}
                      onChange={(e) => patch(i, { title: e.target.value })}
                    />
                  </label>
                  <small>
                    برای نمایش بخش دوم عنوان با رنگ متفاوت، آن را در خط بعد
                    بنویسید.
                  </small>
                  <label>
                    توضیحات اسلاید
                    <textarea
                      rows={3}
                      maxLength={300}
                      value={slide.description}
                      onChange={(e) =>
                        patch(i, { description: e.target.value })
                      }
                    />
                  </label>
                  <label>
                    متن دکمه
                    <input
                      maxLength={50}
                      value={slide.buttonText}
                      onChange={(e) => patch(i, { buttonText: e.target.value })}
                    />
                  </label>
                  <label>
                    لینک دکمه
                    <input
                      dir="ltr"
                      maxLength={2048}
                      placeholder="#catalog"
                      value={slide.buttonHref}
                      onChange={(e) => patch(i, { buttonHref: e.target.value })}
                    />
                  </label>
                  <small>
                    برای مخفی کردن دکمه، متن و لینک آن را خالی بگذارید.
                  </small>
                </div>
              </div>
            </section>
          );
        })}
      </fieldset>
      <div className={s.foot}>
        {error && <p role="alert">{error}</p>}
        {saved && (
          <p role="status">
            {slides.length
              ? "پوسترها و ترتیب نمایش ذخیره شدند."
              : "طرح پیش‌فرض فعال شد."}
          </p>
        )}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "در حال ذخیره…" : "ذخیره اسلایدر"}
        </button>
      </div>
    </form>
  );
}
