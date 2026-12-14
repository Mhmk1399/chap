import "@fontsource-variable/vazirmatn";
import "./theme.css";
import "./globals.css";
import { Shell } from "@/components/store";

export const metadata = {
  title: "چاپینو | سفارش آنلاین چاپ",
  description: "انتخاب محصول، محاسبه قیمت چاپ و ثبت درخواست آنلاین چاپینو",
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fa" dir="rtl" data-scroll-behavior="smooth">
      <body>
        <Shell>{children}</Shell>
      </body>
    </html>
  );
}
