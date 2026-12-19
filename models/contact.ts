import { Schema } from "mongoose";
import { required } from "./line-item";

export const contactSchema = new Schema(
  { name: required, phone: required },
  { _id: false },
);
