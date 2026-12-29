import {
  Schema,
  models,
  model,
  type InferSchemaType,
  type Model,
} from "mongoose";
const schema = new Schema({
  order: { type: Schema.Types.ObjectId, required: true },
  sku: { type: String, required: true },
  kind: { type: String, enum: ["production", "journey"], required: true },
  index: { type: Number, required: true },
  author: { type: String, required: true },
  role: { type: String, required: true },
  text: { type: String, required: true, maxlength: 1500 },
  at: { type: Date, default: Date.now },
});
schema.index({ order: 1, sku: 1, kind: 1, index: 1, _id: -1 });
type Comment = InferSchemaType<typeof schema>;
export const StepComment =
  (models.StepComment as Model<Comment>) || model("StepComment", schema);
