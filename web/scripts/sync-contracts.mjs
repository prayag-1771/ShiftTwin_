// Copies the shared contract into the site: TypeScript types from schema.json,
// and the sample stations that the site shows when the API is not reachable.
// Run with: npm run contracts
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const contracts = join(web, "..", "contracts");
const out = join(web, "src", "contracts");

const schema = JSON.parse(await readFile(join(contracts, "schema.json"), "utf8"));
for (const shape of Object.values(schema.$defs)) {
  // Titles on every field would become a separate type for every number.
  for (const field of Object.values(shape.properties ?? {})) delete field.title;
}

await mkdir(out, { recursive: true });
await writeFile(
  join(out, "types.ts"),
  await compile(schema, "Contracts", {
    unreachableDefinitions: true,
    additionalProperties: false,
    bannerComment: "/* Generated from contracts/schema.json by `npm run contracts`. Do not edit. */",
  }),
);
for (const name of ["stations", "shift_replay", "advice", "parsed_limits", "video_measurement"]) {
  await copyFile(join(contracts, "examples", `${name}.json`), join(out, `${name}.json`));
}
console.log("contracts synced");
