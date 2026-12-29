import { claimSchema } from "./production";
import { Schema } from "mongoose";
import type { Step, Journey } from "@/lib/journey";
const question = new Schema(
  {
    label: { type: String, required: true },
    kind: String,
    required: Boolean,
    options: [String],
  },
  { _id: false },
);
const base = {
  action: { type: String, enum: ["payment", "artwork"] },
  artwork: {
    type: new Schema(
      {
        productionRole: String,
        designRole: String,
        aiFee: Number,
        designFee: Number,
      },
      { _id: false },
    ),
    default: undefined,
  },
  roleKey: String,
  customerApproval: Boolean,
  rejectTo: Number,
  smsEnabled: Boolean,
  smsText: String,
  smsRequest: String,
  smsApproved: String,
  smsRejected: String,
  title: { type: String, required: true },
  actor: { type: String, enum: ["admin", "customer"], required: true },
  hint: String,
  fields: [question],
};
export const stepSchema = new Schema<Step>(base, { _id: false });
const files = {
  type: [
    new Schema(
      {
        id: String,
        field: Number,
        name: String,
        mime: String,
        size: Number,
      },
      { _id: false },
    ),
  ],
  default: undefined,
};
const instance = new Schema(
  {
    ...base,
    choice: { type: String, enum: ["ready", "ai", "design"] },
    processingAt: String,
    claim: claimSchema,
    submittedAt: String,
    completedAt: String,
    files,
    note: String,
    reviewNote: String,
    answers: { type: [String], default: undefined },
  },
  { _id: false },
);
const entry = new Schema(
  {
    index: Number,
    completedAt: String,
    note: String,
    reviewNote: String,
    answers: { type: [String], default: undefined },
    files,
  },
  { _id: false },
);
const revision = new Schema(
  {
    reviewer: String,
    from: Number,
    to: Number,
    reason: String,
    at: String,
    entries: [entry],
  },
  { _id: false },
);
export const journeySchema = new Schema<Journey>(
  {
    sku: String,
    title: String,
    steps: [instance],
    history: { type: [revision], default: undefined },
  },
  { _id: false },
);
