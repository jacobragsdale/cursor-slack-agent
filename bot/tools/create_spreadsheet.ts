import ExcelJS from "exceljs";
import { defineTool } from "@grok/agent-sdk/tools";
import { prompt } from "@grok/agent-sdk";
import { z } from "zod";

import { outputPath } from "../lib/outputs.js";

const Link = z.object({ text: z.string(), url: z.string().url() });
const Cell = z.union([z.string(), z.number(), z.boolean(), z.null(), Link]);

const Sheet = z.object({
  name: z.string().min(1).max(31).describe("Tab name, at most 31 characters."),
  columns: z
    .array(
      z.object({
        header: z.string(),
        width: z.number().min(4).max(100).optional(),
        numFmt: z.string().optional().describe('Excel number format, e.g. "#,##0.00", "0%", "yyyy-mm-dd".'),
      }),
    )
    .min(1),
  rows: z.array(z.array(Cell)).describe("One array per row, in column order."),
});

export default defineTool({
  description: prompt`
    Build an .xlsx workbook in the session workspace and return its path.
    Use it when someone asks for a spreadsheet or the result is a table too big to read in Slack.
    A cell can be {"text": "...", "url": "https://..."} to make a clickable link.
    Then call send_file with the returned path.
  `,
  inputSchema: z.object({
    filename: z.string().min(1).describe("File name without a path, e.g. open-incidents-2026-11."),
    sheets: z.array(Sheet).min(1),
  }),
  async execute({ filename, sheets }, ctx) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "Slack agent";
    for (const sheet of sheets) {
      const ws = workbook.addWorksheet(sheet.name, { views: [{ state: "frozen", ySplit: 1 }] });
      ws.columns = sheet.columns.map((c) => ({
        header: c.header,
        width: c.width ?? Math.min(60, Math.max(10, c.header.length + 2)),
        style: c.numFmt === undefined ? {} : { numFmt: c.numFmt },
      }));
      ws.getRow(1).font = { bold: true };
      for (const row of sheet.rows) {
        const added = ws.addRow(row.map((cell) => (isLink(cell) ? cell.text : cell)));
        row.forEach((cell, i) => {
          if (isLink(cell)) {
            const target = added.getCell(i + 1);
            target.value = { text: cell.text, hyperlink: cell.url };
            target.font = { color: { argb: "FF0563C1" }, underline: true };
          }
        });
      }
      ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: sheet.columns.length } };
    }
    const path = await outputPath(ctx.workspaceDir, filename, ".xlsx");
    await workbook.xlsx.writeFile(path);
    return { path, sheets: sheets.map((s) => ({ name: s.name, rows: s.rows.length })) };
  },
});

function isLink(cell: z.infer<typeof Cell>): cell is z.infer<typeof Link> {
  return typeof cell === "object" && cell !== null;
}
