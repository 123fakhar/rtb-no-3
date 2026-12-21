import ExcelJS from "exceljs";

export const workbookMime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export async function workbookBuffer(headers: string[], rows: (string | number)[][]) {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Report");
  sheet.addRow(headers);
  sheet.getRow(1).font = { bold: true };
  for (const row of rows) sheet.addRow(row);
  sheet.columns.forEach((column) => {
    column.width = 22;
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function workbookFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const buffer = await workbookBuffer(headers, rows);
  return {
    filename,
    mime: workbookMime,
    base64: buffer.toString("base64"),
  };
}
