"use client";
import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { api, message, fa } from "@/components/store";
import type { AccountData, PrintFile, Address } from "@/lib/types";
import styles from "./account.module.css";

export function useAccount() {
  const [data, setData] = useState<AccountData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    api<AccountData>("account")
      .then((d) => active && setData(d))
      .catch((e) => active && setError(message(e)));
    return () => {
      active = false;
    };
  }, []);
  return { data, setData, error };
}

export const digits = (value: string) =>
  value.replace(/[۰-۹٠-٩]/g, (d) => String(d.charCodeAt(0) % 16)).trim();
export const sideTitle = (side: PrintFile["side"]) =>
  side === "front" ? "روی کار" : "پشت کار";
export const addressText = (a: Address) =>
  [a.title, a.city, a.street, "کد پستی " + a.postalCode].join("، ");
export function FileLink({
  file,
  admin = false,
}: {
  file: PrintFile;
  admin?: boolean;
}) {
  return (
    <a
      className={styles.fileLink}
      download
      href={
        (admin ? "/api/admin/print-files/" : "/api/print-files/") +
        encodeURIComponent(file.id)
      }
    >
      <Download size={17} />
      <span>
        {sideTitle(file.side)} · <bdi>{file.name}</bdi> (
        {fa(Math.ceil(file.size / 1024))} کیلوبایت)
      </span>
    </a>
  );
}
