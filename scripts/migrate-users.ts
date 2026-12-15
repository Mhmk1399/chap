import { loadEnvConfig } from "@next/env";
import mongoose from "mongoose";
import { connect } from "../lib/db";
import { User } from "../models/user";
import { parsePermissions } from "../lib/access";
export async function migrateUsers() {
  await User.init();
  let copied = 0;
  for (const [collection, role] of [
    ["customers", "user"],
    ["staffaccounts", "admin"],
  ] as const) {
    for await (const old of mongoose.connection
      .collection(collection)
      .find({})) {
      const prior = await User.findById(old._id).lean();
      if (prior) {
        if (
          role === "user"
            ? prior.phone !== old.phone
            : prior.username !== old.username
        )
          throw new Error("Identity conflict in " + collection);
        continue;
      }
      await User.create({
        _id: old._id,
        name: old.name,
        passwordHash: old.passwordHash,
        role,
        createdAt: old.createdAt,
        active: old.active ?? true,
        revision: old.revision ?? 0,
        ...(role === "user"
          ? {
              phone: old.phone,
              phoneVerified: old.phoneVerified,
              addresses: old.addresses,
            }
          : {
              username: old.username,
              permissions: parsePermissions(old.permissions),
            }),
      });
      copied++;
    }
  }
  await User.updateOne(
    { username: "admin", role: "superadmin" },
    { $setOnInsert: { name: "مدیر اصلی" } },
    { upsert: true },
  );
  return copied;
}
if (process.argv[1]?.endsWith("migrate-users.ts")) {
  loadEnvConfig(process.cwd(), true);
  connect()
    .then(migrateUsers)
    .then((count) => console.log("Migrated users:", count))
    .catch((e) => {
      console.error("Migration stopped", e.name, e.code);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}
