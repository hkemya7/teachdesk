import { useEffect } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { useSettings } from './db/settings';
import { BottomTabs } from './components/BottomTabs';
import { ToastHost } from './components/ui';
import { HomeScreen } from './screens/home/HomeScreen';
import { TodoScreen } from './screens/todo/TodoScreen';
import { ClassesLayout, ClassesIndex } from './screens/classes/ClassesLayout';
import { ClassDetail } from './screens/classes/ClassDetail';
import { StudentProfile } from './screens/students/StudentProfile';
import { IncidentsScreen } from './screens/incidents/IncidentsScreen';
import { AnalysisScreen } from './screens/analysis/AnalysisScreen';
import { SettingsScreen } from './screens/settings/SettingsScreen';
import { TestBuilder } from './screens/tests/TestBuilder';
import { TestDetail } from './screens/tests/TestDetail';
import { SmartImport } from './screens/import/SmartImport';
import { GradebookScreen } from './screens/grades/GradebookScreen';
import { TrackerScreen } from './screens/grades/TrackerScreen';
import { ShareHost } from './io/share';
import { SkillsScreen } from './screens/settings/SkillsScreen';
import { BackupScreen } from './screens/settings/BackupScreen';
import { SecurityScreen } from './screens/settings/SecurityScreen';
import { LockGate } from './security/LockScreen';
import { WelcomeGuide } from './screens/onboarding/WelcomeGuide';
import { AttendanceScreen } from './screens/attendance/AttendanceScreen';
import { ClassMode, PickerRedirect } from './screens/classmode/ClassMode';
import { WordSetsScreen } from './screens/words/WordSetsScreen';
import { WordSetEditor } from './screens/words/WordSetEditor';
import { ParentMessage } from './screens/messages/ParentMessage';
import { ParentReports } from './screens/messages/ParentReports';
import { ExitTicketDetail, ExitTicketsScreen } from './screens/assess/ExitTickets';
import { ClassRubrics, RubricEditor, RubricScoring, RubricsLibrary } from './screens/assess/Rubrics';
import { InterventionDetail, InterventionsScreen } from './screens/assess/Interventions';
import { TemplatesScreen } from './screens/settings/TemplatesScreen';
import { AiSettingsScreen } from './screens/settings/AiSettingsScreen';

/** Keeps <html> in sync with the chosen language (RTL) and theme (dark mode). */
function useDocumentPrefs() {
  const { language, theme } = useSettings();
  useEffect(() => {
    const el = document.documentElement;
    el.lang = language;
    el.dir = language === 'ar' ? 'rtl' : 'ltr';
  }, [language]);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#020617' : '#f8fafc');
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}

export default function App() {
  useDocumentPrefs();
  return (
    <HashRouter>
      {/* Nothing of the app is shown until it is unlocked (when a PIN is set). */}
      <LockGate>
      <div className="min-h-full">
        <Routes>
          <Route path="/" element={<HomeScreen />} />
          <Route path="/todo" element={<TodoScreen />} />
          {/* Classes use a split view on iPad: list on the left, details on the right. */}
          <Route path="/classes" element={<ClassesLayout />}>
            <Route index element={<ClassesIndex />} />
            <Route path=":classId" element={<ClassDetail />} />
            <Route path=":classId/import" element={<SmartImport />} />
            <Route path=":classId/students/:studentId" element={<StudentProfile />} />
            <Route path=":classId/import-tests" element={<SmartImport />} />
            <Route path=":classId/import-grades" element={<SmartImport />} />
            <Route path=":classId/tracker" element={<TrackerScreen />} />
            <Route path=":classId/attendance" element={<AttendanceScreen />} />
            <Route path=":classId/picker" element={<PickerRedirect />} />
            <Route path=":classId/students/:studentId/message" element={<ParentMessage />} />
            <Route path=":classId/parent-reports" element={<ParentReports />} />
            <Route path=":classId/exit-tickets" element={<ExitTicketsScreen />} />
            <Route path=":classId/exit-tickets/:ticketId" element={<ExitTicketDetail />} />
            <Route path=":classId/rubrics" element={<ClassRubrics />} />
            <Route path=":classId/rubrics/score" element={<RubricScoring />} />
            <Route path=":classId/interventions" element={<InterventionsScreen />} />
            <Route path=":classId/interventions/:planId" element={<InterventionDetail />} />
            <Route path=":classId/tests/new" element={<TestBuilder />} />
            <Route path=":classId/tests/:testId" element={<TestDetail />} />
            <Route path=":classId/tests/:testId/edit" element={<TestBuilder />} />
          </Route>
          {/* The gradebook is wide, so it uses the whole screen (outside the iPad split view). */}
          <Route path="/classes/:classId/grades/:quarter" element={<GradebookScreen />} />
          {/* Class Mode also uses the whole screen (and can go full screen on a projector). */}
          <Route path="/classes/:classId/class-mode" element={<ClassMode />} />
          <Route path="/rubrics" element={<RubricsLibrary />} />
          <Route path="/rubrics/:rubricId" element={<RubricEditor />} />
          <Route path="/words" element={<WordSetsScreen />} />
          <Route path="/words/:setId" element={<WordSetEditor />} />
          <Route path="/incidents" element={<IncidentsScreen />} />
          <Route path="/analysis" element={<AnalysisScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="/settings/skills" element={<SkillsScreen />} />
          <Route path="/settings/backup" element={<BackupScreen />} />
          <Route path="/settings/security" element={<SecurityScreen />} />
          <Route path="/settings/templates" element={<TemplatesScreen />} />
          <Route path="/settings/ai" element={<AiSettingsScreen />} />
        </Routes>
        <BottomTabs />
        <WelcomeGuide />
        <ShareHost />
      </div>
      </LockGate>
      <ToastHost />
    </HashRouter>
  );
}
