import { sectionContentSchema } from "../lib/content/types";
import { NAV_ITEMS } from "../lib/navConfig";

const failures = NAV_ITEMS.flatMap((item) => {
  const result = sectionContentSchema.safeParse(item.content);
  return result.success ? [] : [`${item.id}: ${result.error.message}`];
});

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`Content OK: ${NAV_ITEMS.length} sections`);
