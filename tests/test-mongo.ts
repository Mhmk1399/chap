import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir, homedir } from "node:os";
import { join } from "node:path";
import { createServer, type AddressInfo } from "node:net";
import type { TestContext } from "node:test";
import mongoose from "mongoose";
import { connect } from "../lib/db";

// Never use a developer's MONGODB_URI for browser tests.
export async function testMongo(t: TestContext) {
  const cache = join(homedir(), ".cache", "mongodb-binaries");
  const cached = (await readdir(cache).catch(() => [] as string[])).find((n) =>
    n.startsWith("mongod-" + process.arch + "-" + process.platform + "-"),
  );
  const binary =
    process.env.MONGOD_BINARY || (cached ? join(cache, cached) : "mongod");
  const socket = createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const { port } = socket.address() as AddressInfo;
  await new Promise<void>((resolve) => socket.close(() => resolve()));
  const dir = await mkdtemp(join(tmpdir(), "chap-checkout-"));
  const child = spawn(
    binary,
    [
      "--bind_ip",
      "127.0.0.1",
      "--port",
      String(port),
      "--dbpath",
      dir,
      "--nounixsocket",
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const closed = new Promise<void>((resolve) =>
    child.once("close", () => resolve()),
  );
  t.after(async () => {
    try {
      await mongoose.disconnect();
    } finally {
      child.kill("SIGTERM");
      await closed;
      await rm(dir, { recursive: true, force: true });
    }
  });
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("MongoDB startup timeout")),
      20000,
    );
    let log = "";
    child.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.once("exit", () => {
      clearTimeout(timer);
      reject(new Error(log.slice(-1200)));
    });
    child.stdout.on("data", (chunk) => {
      log = (log + chunk.toString()).slice(-8000);
      if (log.includes("Waiting for connections")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
  process.env.MONGODB_URI = "mongodb://127.0.0.1:" + port + "/chap_checkout";
  await connect();
}
