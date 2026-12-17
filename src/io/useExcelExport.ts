import { useCallback } from 'react';
import { useT } from '../i18n/useT';
import { useThresholds } from '../analysis/useAnalysis';
import { toast } from '../components/ui';
import { shareOrDownload } from './share';

/**
 * Returns a function that exports a class (or one student, when studentId is given)
 * to an .xlsx file and opens the iOS share sheet (download on other devices).
 */
export function useExcelExport() {
  const { t, lang } = useT();
  const thresholds = useThresholds();
  return useCallback(async (classId: number, studentId?: number) => {
    toast(t('excel.preparing'));
    const { exportWorkbook } = await import('./excel');
    const { blob, filename } = await exportWorkbook(classId, lang, thresholds, studentId);
    await shareOrDownload(blob, filename);
  }, [t, lang, thresholds]);
}
