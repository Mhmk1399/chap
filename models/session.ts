import { Schema, models, model, type Model } from "mongoose";
type Session = {
  shopDigest?: string;
  digest: string;
  expires: Date;
  subject: string;
  revision: number;
  scope: "shop" | "admin";
};
const schema = new Schema<Session>({
  shopDigest: { type: String, index: true },
  digest: { type: String, unique: true, required: true },
  expires: { type: Date, expires: 0, required: true },
  subject: { type: String, required: true, index: true },
  revision: { type: Number, required: true },
  scope: { type: String, enum: ["shop", "admin"], required: true },
});
export const Sessions =
  (models.Session as Model<Session>) || model<Session>("Session", schema);
