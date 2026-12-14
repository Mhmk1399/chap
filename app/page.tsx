"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowUpLeft } from "lucide-react";
import { money, Status, useShop } from "@/components/store";
import { Cover } from "@/components/gallery";
import { Art } from "@/components/art";

function Catalog() {
  const { products, pending, error } = useShop();
  const q = useSearchParams().get("q") || "";
  const [filter, setFilter] = useState("");
  const normalize = (text: string) =>
    text.replace(/[\s‌]/g, "").replace(/ي/g, "ی").replace(/ك/g, "ک");
  const matches = products.filter(
    (p) =>
      normalize(p.title + p.category).includes(normalize(q)) &&
      (!filter || q || filter === p.category),
  );
  return (
    <section id="catalog">
      <div className="sectionHead">
        <h2>{q ? "نتایج جستجو برای «" + q + "»" : "محصولات چاپی"}</h2>
        {q ? (
          <Link href="/#catalog" onClick={() => setFilter("")}>
            نمایش همه
          </Link>
        ) : (
          <div className="filters">
            {["", ...new Set(products.map((p) => p.category))].map((c) => (
              <button
                key={c}
                aria-pressed={filter === c}
                onClick={() => setFilter(c)}
              >
                {c || "همه"}
              </button>
            ))}
          </div>
        )}
      </div>
      {pending || error ? (
        <Status error={error} />
      ) : matches.length ? (
        <div className="grid">
          {matches.map((p) => (
            <Link className="tile" href={"/product/" + p.slug} key={p.slug}>
              <Cover id={p.images?.[0]} slug={p.slug} title={p.title} />
              <div className="caption">
                <div>
                  <h3>{p.title}</h3>
                  <span>
                    از {money(Math.min(...p.variants.map((v) => v.price)))}
                  </span>
                </div>
                <ArrowUpLeft />
              </div>
            </Link>
          ))}
        </div>
      ) : (
        <p className="status">محصولی پیدا نشد.</p>
      )}
    </section>
  );
}

export default function Home() {
  return (
    <>
      <section className="splash">
        <div className="heroText">
          <h1>
            چاپ آنلاین،
            <br />
            <em>به رنگ شما</em>
          </h1>
          <p>
            از کارت ویزیت تا بسته‌بندی، مشخصات چاپ را انتخاب کنید و همان لحظه
            قیمت بگیرید.
          </p>
          <Link className="action" href="#catalog">
            انتخاب محصول <ArrowLeft size={20} />
          </Link>
        </div>
        <Art hero slug="hero" />
      </section>
      <Suspense fallback={<Status error="" />}>
        <Catalog />
      </Suspense>
    </>
  );
}
