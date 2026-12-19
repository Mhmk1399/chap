import { Schema, model, models, type Model, type Types } from "mongoose";
import { integer, required } from "./line-item";
type PaymentRecord = {
  order: Types.ObjectId;
  amount: number;
  authority?: string;
  status: "pending" | "expired" | "paid";
  requestedAt: Date;
  paidAt?: Date;
  paidRef?: string;
};
const schema = new Schema<PaymentRecord>(
  {
    order: { type: Schema.Types.ObjectId, required: true, ref: "Order" },
    amount: integer,
    status: { ...required, enum: ["pending", "expired", "paid"] },
    authority: {
      type: String,
      unique: true,
      sparse: true,
      required: function (this: PaymentRecord) {
        return this.status !== "paid";
      },
    },
    requestedAt: { type: Date, required: true, default: Date.now },
    paidAt: Date,
    paidRef: {
      type: String,
      required: function (this: PaymentRecord) {
        return this.status === "paid";
      },
    },
  },
  { timestamps: true },
);
schema.index(
  { order: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } },
);
schema.index({ order: 1, requestedAt: -1 });
export const Payment =
  (models.Payment as Model<PaymentRecord>) ||
  model<PaymentRecord>("Payment", schema);
