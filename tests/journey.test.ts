import { test } from "node:test";
import assert from "node:assert/strict";
import { parseSteps, validateAnswers } from "../lib/journey-store";
const config = {
  actor: "customer",
  title: "تأیید طرح",
  fields: [
    { label: "نسخه", kind: "select", options: ["اول", "دوم"], required: true },
    { label: "تعداد", kind: "number", required: true },
    { label: "تأیید", kind: "checkbox", required: true },
  ],
};
test("journey forms reject forged settings and invalid answers", () => {
  const [step] = parseSteps([
    { ...config, completedAt: "yesterday", answers: ["forged"] },
  ]);
  assert.ok(!("completedAt" in step));
  assert.throws(() => parseSteps([{ ...config, actor: "guest" }]));
  assert.throws(() =>
    parseSteps([
      { ...config, fields: [{ ...config.fields[0], options: ["اول", "اول"] }] },
    ]),
  );
  for (const bad of [
    [],
    ["سوم", "۳", "yes"],
    ["اول", "۱۲", ""],
    ["دوم", "a", "yes"],
  ])
    assert.throws(() => validateAnswers(step, bad));
  assert.deepEqual(validateAnswers(step, ["دوم", "۳۲", "yes"]), [
    "دوم",
    "32",
    "yes",
  ]);
});
test("review targets must be earlier steps", () => {
  const start = { title: "طراحی", actor: "admin", fields: [] };
  for (const target of [-1, 1, 2, "0", 0.5])
    assert.throws(() => parseSteps([start, { ...config, rejectTo: target }]));
  assert.throws(() => parseSteps([{ ...start, rejectTo: 0 }]));
  assert.equal(parseSteps([start, { ...config, rejectTo: 0 }])[1].rejectTo, 0);
});
test("approval message templates are validated independently", () => {
  const step = {
    ...config,
    smsEnabled: true,
    smsText: "نوبت شما",
    smsApproved: "تأیید {order}",
    smsRequest: "بررسی {step}",
    smsRejected: "رد {reason}",
  };
  assert.equal(parseSteps([step])[0].smsRejected, step.smsRejected);
  for (const key of ["smsApproved", "smsRequest", "smsRejected"]) {
    assert.throws(() => parseSteps([{ ...step, [key]: " " }]));
    assert.throws(() => parseSteps([{ ...step, [key]: "x".repeat(401) }]));
  }
});
