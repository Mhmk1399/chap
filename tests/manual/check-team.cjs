const sharp = require("sharp");
const list = require("../../.local/test-logins.json");
async function check({ login, password, id }) {
  const customer = id === "customer";
  const url = "http://localhost:3000/api/" + (customer ? "account" : "admin");
  const send = (data, cookie = "") =>
    fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify(data),
    });
  const res = await send({
    action: "login",
    password,
    ...(customer ? { phone: login } : { username: login }),
  });
  const d = await res.json();
  if (!res.ok) process.exitCode = 1;
  console.log(
    id,
    res.status,
    d.me?.roleName,
    d.orders
      ?.filter((o) => o.items?.some((i) => i.slug === "qa-print-card"))
      .map((o) => [o.number, o.journeys?.[0]?.steps?.[0]?.title]),
    d.tasks
      ?.filter((t) => t.title.includes("آزمایشی"))
      .map((t) => [t.stage, t.writable]),
    d.error,
  );
  if (res.ok)
    await send(
      { action: "logout" },
      res.headers.get("set-cookie").split(";")[0],
    );
}
(async () => {
  for (let i = 0; i < 2; i++)
    await sharp(
      Buffer.from(
        '<svg width="1050" height="600" xmlns="http://www.w3.org/2000/svg"><rect width="1050" height="600" fill="#102442"/><rect x="24" y="24" width="1002" height="552" fill="none" stroke="white" stroke-width="3"/><text x="90" y="275" fill="white" font-size="80">CHAP / QA</text><text x="90" y="395" fill="#6ed9ce" font-size="40">' +
          (i ? "02   PRINT PROOF" : "01   CUSTOMER FILE") +
          "</text></svg>",
      ),
    )
      .png()
      .toFile(".local/" + (i ? "proof" : "customer") + ".png");
  for (let i = 0; i < list.length; i += 3)
    await Promise.all(list.slice(i, i + 3).map(check));
})();
