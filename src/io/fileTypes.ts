/**
 * Every spreadsheet type the app can read, for <input type="file" accept>.
 * Includes macro workbooks (.xlsm, like the school's gradebook), old .xls, .xlsb,
 * CSV, OpenDocument and Apple Numbers. Both extensions and MIME types are listed,
 * because Windows filters by extension and iOS by file type.
 */
export const SPREADSHEET_ACCEPT = [
  '.xlsx', '.xlsm', '.xlsb', '.xls', '.csv', '.ods', '.numbers',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel.sheet.macroEnabled.12',
  'application/vnd.ms-excel.sheet.binary.macroEnabled.12',
  'application/vnd.ms-excel',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.apple.numbers',
  'text/csv',
].join(',');
