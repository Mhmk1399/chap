import { Schema, models, model, type Model } from "mongoose";
import { sellerKeys, type Seller } from "@/lib/seller-fields";
const schema = new Schema<Seller & { _id: string }>(
  {
    _id: String,
    ...Object.fromEntries(sellerKeys.map((k) => [k, String])),
    logo: String,
    revision: Number,
  },
  { versionKey: false },
);
export const Sellers =
  (models.Seller as Model<Seller & { _id: string }>) || model("Seller", schema);
