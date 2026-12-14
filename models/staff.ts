import { Schema, model, models, type Model } from "mongoose";
import { areas, type Staff } from "@/lib/admin-types";

type StaffRecord = Staff & { passwordHash: string };
const schema = new Schema<StaffRecord>(
  {
    username: { type: String, required: true, unique: true, immutable: true },
    name: { type: String, required: true },
    active: { type: Boolean, required: true },
    revision: { type: Number, default: 0, required: true },
    passwordHash: { type: String, required: true, select: false },
    permissions: Object.fromEntries(
      Object.keys(areas).map((key) => [
        key,
        { type: String, enum: ["none", "read", "write"], required: true },
      ]),
    ),
  },
  { timestamps: true },
);
export const StaffAccounts =
  (models.StaffAccount as Model<StaffRecord>) ||
  model<StaffRecord>("StaffAccount", schema);
