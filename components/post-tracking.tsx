"use client";
import { useEffect, useState } from "react";
import { Copy, ExternalLink } from "lucide-react";
import s from "./post-tracking.module.css";

export function PostTracking({ code }: { code: string }) {
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3000);
    return () => clearTimeout(timer);
  }, [notice]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setNotice("کپی شد");
    } catch {
      setNotice("کد را انتخاب و دستی کپی کنید.");
    }
  }
  return (
    <section className={s.tracking}>
      <span>
        کد رهگیری پست · <bdi dir="ltr">{code}</bdi>
      </span>
      <button type="button" onClick={copy}>
        <Copy size={16} />
        کپی کد
      </button>
      <a
        href="https://tracking.post.ir/"
        target="_blank"
        rel="noopener noreferrer"
      >
        پیگیری مرسوله در پست <ExternalLink size={16} />
      </a>
      <span role="status">{notice}</span>
    </section>
  );
}
