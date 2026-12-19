import { Schema, model, models, type Model, type Types } from "mongoose";
type ShipmentRecord = {
  order: Types.ObjectId;
  tracking?: string;
  status: "preparing" | "shipped" | "delivered" | "cancelled";
  shippedAt?: Date;
  deliveredAt?: Date;
};
const schema = new Schema<ShipmentRecord>(
  {
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    tracking: { type: String, trim: true, maxlength: 64 },
    status: {
      type: String,
      required: true,
      enum: ["preparing", "shipped", "delivered", "cancelled"],
    },
    shippedAt: Date,
    deliveredAt: Date,
  },
  { timestamps: true },
);
schema.index({ order: 1, createdAt: -1 });
export const Shipment =
  (models.Shipment as Model<ShipmentRecord>) ||
  model<ShipmentRecord>("Shipment", schema);
