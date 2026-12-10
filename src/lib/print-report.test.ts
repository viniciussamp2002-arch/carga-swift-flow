import { expect, it } from "vitest";
import { tableHtml as groupedTable } from "./print-report";
import { pickTable as pickGrouped } from "./print-columns";
it("prints the scheduling date once per day and a thick line between days", () => {
  const html = groupedTable(["Data", "NF"], [["09/12", "1"], ["09/12", "2"], ["10/12", "3"]], [], undefined, undefined, undefined, { groups: ["a", "a", "b"], merge: 0 });
  expect(html.match(/09\/12/g)).toHaveLength(1);
  expect(html).toContain('<td class="mg" rowspan="2">09/12</td>');
  expect(html.match(/class="grp"/g)).toHaveLength(1);
});
it("keeps the line between days when the date column is not printed", () => {
  const t = pickGrouped(["data", "nf"], ["nf"], { head: ["Data", "NF"], rows: [["09/12", "1"], ["10/12", "2"]], merge: 0 });
  expect(t.merge).toBeUndefined();
  const html = groupedTable(t.head, t.rows, [], undefined, undefined, undefined, { groups: ["a", "b"], merge: t.merge });
  expect(html).not.toContain("rowspan");
  expect(html.match(/class="grp"/g)).toHaveLength(1);
});
