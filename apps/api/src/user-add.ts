import { input, password as passwordPrompt } from "@inquirer/prompts";
import { addUser } from "./users.js";

const args = process.argv.slice(2);
const option = (name: string) => {
  const position = args.indexOf(name);
  if (position === -1) return undefined;
  if (!args[position + 1] || args[position + 1].startsWith("--")) throw new Error(`${name} needs a value`);
  return args[position + 1];
};

async function main() {
  if (!process.env.BETTER_AUTH_SECRET || process.env.BETTER_AUTH_SECRET.length < 32) throw new Error("BETTER_AUTH_SECRET must be set to at least 32 characters");
  if (args.includes("--help")) {
    console.log("Usage: npm run user:add -w @shoppy/api -- [--name NAME] [--email EMAIL] [--password-stdin]");
    return;
  }
  const name = option("--name") ?? await input({ message: "Name" });
  const email = option("--email") ?? await input({ message: "Email" });
  let userPassword: string;
  if (args.includes("--password-stdin")) {
    userPassword = (await new Promise<string>((resolve, reject) => {
      const chunks: Buffer[] = [];
      process.stdin.on("data", (chunk: Buffer) => chunks.push(chunk));
      process.stdin.on("error", reject);
      process.stdin.on("end", () => resolve(Buffer.concat(chunks).toString("utf8").replace(/\r?\n$/, "")));
    }));
  } else {
    userPassword = await passwordPrompt({ message: "Password", mask: "*" });
  }
  const result = await addUser(name, email, userPassword);
  console.log(`Created ${result.user.email} (${result.user.id})`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Could not create user");
  process.exitCode = 1;
});
