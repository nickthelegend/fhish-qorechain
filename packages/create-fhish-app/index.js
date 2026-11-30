import { cp, mkdir, readdir, readFile, writeFile, unlink } from "node:fs/promises";
import { basename, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";

export async function createApp(directory) {
  const dest = resolve(directory);
  await mkdir(dest, {recursive:true});
  if ((await readdir(dest)).length) throw new Error("Choose an empty destination directory");
  const template = fileURLToPath(new URL("./template", import.meta.url));
  for (const entry of await readdir(template)) {
    await cp(join(template, entry), join(dest, entry), {recursive:true,force:false,errorOnExist:true});
  }
  const pkg = JSON.parse(await readFile(join(dest,"package.template"),"utf8"));
  pkg.name = basename(dest).toLowerCase().replace(/[^a-z0-9-]/g,"-") || "fhish-app";
  await writeFile(join(dest,"package.json"),JSON.stringify(pkg,null,2)+"\n");
  await unlink(join(dest,"package.template"));
  return dest;
}
