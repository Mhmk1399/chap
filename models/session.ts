import { Schema, models, model, type Model } from "mongoose";

// Only new, identity-bound sessions are accepted. Legacy shared sessions expire via TTL.
type Session = {
  digest: string;
  expires: Date;
  subject: string;
  revision: number;
};
const schema = new Schema<Session>(
  {
    digest: { type: String, unique: true, required: true },
    expires: { type: Date, expires: 0, required: true },
    subject: { type: String, required: true, index: true },
    revision: { type: Number, required: true },
  },
  { collection: "adminsessions" },
);
export const Sessions =
  (models.StaffSession as Model<Session>) ||
  model<Session>("StaffSession", schema);
