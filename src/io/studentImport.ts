import * as XLSX from 'xlsx';

export const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

/** Blank class-list template with the expected columns and one example row. */
export function studentTemplate(className: string): Blob {
  const ws = XLSX.utils.aoa_to_sheet([
    ['Student ID', 'Student Name', 'Class'],
    ['1001', 'Example Student', className || '7A'],
  ]);
  ws['!cols'] = [{ wch: 14 }, { wch: 30 }, { wch: 10 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Students');
  const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([out], { type: XLSX_MIME });
}
