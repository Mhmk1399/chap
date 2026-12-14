"use client";
import { useEffect, useRef, useState } from "react";
import { Check, CloudUpload, ImagePlus, Star, Trash2 } from "lucide-react";
import { fa, message } from "@/components/store";
import styles from "./product-images.module.css";

const max = 12;
const formats = ["image/jpeg", "image/png", "image/webp"];

type Props = {
  images: string[];
  onChange: (images: string[]) => void;
  readOnly: boolean;
  onBusy: (value: boolean) => void;
};

export function ProductImages({ images, onChange, readOnly, onBusy }: Props) {
  const picker = useRef<HTMLInputElement>(null);
  const controller = useRef<AbortController | null>(null);
  const [dragging, drag] = useState(false);
  const [progress, setProgress] = useState("");
  const [errors, setErrors] = useState<string[]>([]);
  useEffect(() => () => controller.current?.abort(), []);

  async function upload(files: File[]) {
    if (controller.current || !files.length || readOnly) return;
    const queue: File[] = [],
      problems: string[] = [];
    for (const file of files) {
      if (!formats.includes(file.type))
        problems.push(file.name + " — فرمت مجاز نیست.");
      else if (file.size === 0 || file.size > 8 * 1024 * 1024)
        problems.push(file.name + " — فایل خالی یا بیش از ۸ مگابایت است.");
      else queue.push(file);
    }
    if (queue.length > max - images.length) {
      setErrors([
        ...problems,
        "فقط " +
          fa(max - images.length) +
          " جای خالی دارید. تعداد کمتری انتخاب کنید.",
      ]);
      return;
    }
    setErrors(problems);
    if (!queue.length) return;
    const request = new AbortController();
    controller.current = request;
    onBusy(true);
    let next = images;
    try {
      for (const [index, file] of queue.entries()) {
        setProgress(
          "در حال بارگذاری عکس " + fa(index + 1) + " از " + fa(queue.length),
        );
        try {
          const result = await fetch("/api/admin/images", {
            method: "POST",
            body: file,
            headers: { "Content-Type": file.type },
            signal: request.signal,
          });
          const data = await result.json();
          if (!result.ok || !data.id)
            throw new Error(data.error || "بارگذاری ناموفق بود.");
          if (request.signal.aborted) return;
          if (next.includes(data.id))
            throw new Error("این عکس قبلاً اضافه شده است.");
          next = [...next, data.id];
          onChange(next);
        } catch (error) {
          if (request.signal.aborted) return;
          problems.push(file.name + " — " + message(error));
          setErrors([...problems]);
        }
      }
    } finally {
      if (!request.signal.aborted) {
        controller.current = null;
        setProgress("");
        onBusy(false);
      }
    }
  }

  return (
    <section className={styles.media}>
      <div className="bar">
        <h3>گالری عکس‌های محصول</h3>
        <span>
          {fa(images.length)} از {fa(max)} عکس
        </span>
      </div>
      {!readOnly && (
        <>
          <input
            ref={picker}
            type="file"
            multiple
            accept={formats.join(",")}
            aria-label="انتخاب عکس‌های محصول"
            style={{ display: "none" }}
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void upload(files);
            }}
          />
          <button
            type="button"
            className={styles.drop}
            data-drag={dragging}
            disabled={!!progress || images.length >= max}
            onDragOver={(e) => {
              e.preventDefault();
              drag(true);
            }}
            onDragLeave={() => drag(false)}
            onDrop={(e) => {
              e.preventDefault();
              drag(false);
              void upload(Array.from(e.dataTransfer.files));
            }}
            onClick={() => picker.current?.click()}
          >
            {progress ? <CloudUpload /> : <ImagePlus />}
            <span aria-live="polite">
              {progress ||
                (images.length === max
                  ? "ظرفیت گالری تکمیل است"
                  : "عکس‌ها را انتخاب کنید یا اینجا بکشید")}
            </span>
            <small>JPG، PNG یا WebP · هر عکس حداکثر ۸ مگابایت</small>
          </button>
          {errors.length > 0 && (
            <div role="alert">
              {errors.map((e, i) => (
                <div key={i}>{e}</div>
              ))}
            </div>
          )}
        </>
      )}
      {images.length > 0 ? (
        <div className={styles.grid}>
          {images.map((id, i) => (
            <div key={id} className={styles.item} data-cover={i === 0}>
              <img
                src={"/api/admin/images/" + id + "?thumb=1"}
                alt={"عکس محصول " + fa(i + 1)}
              />
              <div>
                {!i ? (
                  <strong>
                    <Check />
                    عکس اصلی
                  </strong>
                ) : (
                  !readOnly && (
                    <button
                      type="button"
                      disabled={!!progress}
                      aria-label={
                        "انتخاب عکس " + fa(i + 1) + " به عنوان عکس اصلی"
                      }
                      onClick={() =>
                        onChange([id, ...images.filter((x) => x !== id)])
                      }
                    >
                      <Star />
                      انتخاب اصلی
                    </button>
                  )
                )}
                {!readOnly && (
                  <button
                    type="button"
                    disabled={!!progress}
                    aria-label={"حذف عکس " + fa(i + 1)}
                    title="حذف عکس"
                    onClick={() => {
                      onChange(images.filter((x) => x !== id));
                      setErrors([]);
                    }}
                  >
                    <Trash2 />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        readOnly && <small>عکسی برای این محصول ثبت نشده است.</small>
      )}
      {!readOnly && (
        <small>
          اولین عکس، عکس اصلی است. برای ثبت تغییرات گالری، محصول را ذخیره کنید.
        </small>
      )}
    </section>
  );
}
