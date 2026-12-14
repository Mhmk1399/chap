"use client";
import { useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize2, X } from "lucide-react";
import { Art } from "./art";
import type { Product } from "@/lib/types";
import styles from "./gallery.module.css";
const src = (id: string) => "/api/images/" + id;
const fa = (n: number) => n.toLocaleString("fa-IR");

export function Cover({
  id,
  slug,
  title,
}: {
  id?: string;
  slug: string;
  title: string;
}) {
  const [failed, setFailed] = useState("");
  if (!id || failed === id) return <Art slug={slug} />;
  return (
    <div className={"art " + styles.cover}>
      <img
        loading="lazy"
        src={src(id) + "?thumb=1"}
        alt={title}
        onError={() => setFailed(id)}
      />
    </div>
  );
}

export function Gallery({ product }: { product: Product }) {
  const { images = [], title, slug } = product;
  const [id, choose] = useState(images[0]);
  const [failed, mark] = useState<string[]>([]);
  const modal = useRef<HTMLDialogElement>(null);
  const list = images.filter((i) => !failed.includes(i));
  if (!list.length) return <Art slug={slug} />;
  const current = list.includes(id) ? id : list[0];
  const index = list.indexOf(current);
  const alt = title + "، عکس " + fa(index + 1);
  function move(delta: number) {
    choose(list[(index + delta + list.length) % list.length]);
  }
  return (
    <div className={styles.gallery}>
      <button
        className={"art " + styles.frame}
        onClick={() => modal.current?.showModal()}
        aria-label={"بزرگ‌نمایی " + alt}
      >
        <img
          key={current}
          src={src(current)}
          alt={alt}
          onError={() => mark((old) => [...old, current])}
        />
        <span>
          <Maximize2 size={19} />
        </span>
      </button>
      {list.length > 1 && (
        <div className={styles.thumbs} role="group" aria-label="عکس‌های محصول">
          {list.map((image, i) => (
            <button
              key={image}
              aria-label={"مشاهده عکس " + fa(i + 1)}
              aria-pressed={current === image}
              onClick={() => choose(image)}
            >
              <img src={src(image) + "?thumb=1"} alt="" />
            </button>
          ))}
        </div>
      )}
      <dialog
        className={styles.viewer}
        ref={modal}
        aria-label={title}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") move(1);
          if (e.key === "ArrowRight") move(-1);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) modal.current?.close();
        }}
      >
        <div>
          <button onClick={() => modal.current?.close()} aria-label="بستن">
            <X />
          </button>
          <strong>{title}</strong>
          {list.length > 1 && (
            <>
              <button onClick={() => move(-1)} aria-label="عکس قبلی">
                <ChevronRight />
              </button>
              <span aria-live="polite">
                {fa(index + 1)} از {fa(list.length)}
              </span>
              <button onClick={() => move(1)} aria-label="عکس بعدی">
                <ChevronLeft />
              </button>
            </>
          )}
        </div>
        <img src={src(current)} alt={alt} />
      </dialog>
    </div>
  );
}
