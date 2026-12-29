import { Schema, model, models, type Model } from "mongoose";
import type { Address } from "@/lib/types";
import { areas, type Permissions } from "@/lib/admin-types";

const required = { type: String, required: true };
export const addressSchema = new Schema<Address>(
  { title: required, street: required, city: required, postalCode: required },
  { _id: false },
);
const permissions = new Schema(
  Object.fromEntries(
    Object.keys(areas).map((k) => [
      k,
      {
        ...required,
        ...([
          "payments",
          "shipments",
          "shipping",
          "tasks",
          "production",
          "hero",
          "seller",
        ].includes(k)
          ? { default: "none" }
          : {}),
        enum: k === "dashboard" ? ["none", "read"] : ["none", "read", "write"],
      },
    ]),
  ),
  { _id: false },
);
export type UserRecord = {
  extraRoles?: string[];
  name: string;
  phone?: string;
  username?: string;
  role: string;
  permissions?: Permissions;
  passwordHash?: string;
  phoneVerified?: boolean;
  addresses: Address[];
  active: boolean;
  revision: number;
};
const schema = new Schema<UserRecord>(
  {
    name: required,
    phone: { type: String, unique: true, sparse: true, match: /^09\d{9}$/ },
    username: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      match: /^[a-z][a-z0-9_-]{2,31}$/,
    },
    role: { ...required, default: "user", index: true },
    extraRoles: { type: [String], default: undefined },
    permissions: {
      type: permissions,
      required: function (this: UserRecord): boolean {
        return this.role === "admin";
      },
    },
    passwordHash: {
      type: String,
      select: false,
      required: function (this: UserRecord): boolean {
        return this.username !== "admin";
      },
    },
    phoneVerified: Boolean,
    addresses: [addressSchema],
    active: { type: Boolean, required: true, default: true },
    revision: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
schema.pre("validate", function () {
  if (!this.phone && !this.username)
    this.invalidate("phone", "شناسه ورود لازم است.");
  if (
    (this.username === "admin" && this.role !== "superadmin") ||
    (this.role === "superadmin" && this.username !== "admin" && !this.phone)
  )
    this.invalidate("role", "نقش رزرو شده است.");
});
if (
  process.env.NODE_ENV === "development" &&
  models.User &&
  !models.User.schema.path("extraRoles")
) {
  models.User.db.deleteModel("User");
  if (models.Role) models.Role.db.deleteModel("Role");
}
export const User =
  (models.User as Model<UserRecord>) || model<UserRecord>("User", schema);
export default User;
type RoleRecord = {
  key: string;
  name: string;
  permissions: Permissions;
  revision: number;
};
const roleSchema = new Schema<RoleRecord>(
  {
    key: { ...required, unique: true, immutable: true },
    name: { ...required, unique: true },
    permissions: { type: permissions, required: true },
    revision: { type: Number, default: 0, required: true },
  },
  { timestamps: true },
);
export const Role =
  (models.Role as Model<RoleRecord>) || model<RoleRecord>("Role", roleSchema);
