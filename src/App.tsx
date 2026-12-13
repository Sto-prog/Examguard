import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './components/shared/AuthContext';
import ProtectedRoute from './components/shared/ProtectedRoute';
import Home from './pages/Home';
import StudentRegister from './pages/student/Register';
import StudentLogin from './pages/student/Login';
import StudentDashboard from './pages/student/Dashboard';
import MyUnits from './pages/student/MyUnits';
import MyExams from './pages/student/MyExams';
import StudentResults from './pages/student/Results';
import ExamReview from './pages/student/ExamReview';
import TakeExam from './pages/student/TakeExam';
import LecturerRegister from './pages/lecturer/Register';
import LecturerLogin from './pages/lecturer/Login';
import LecturerDashboard from './pages/lecturer/Dashboard';
import UploadExam from './pages/lecturer/UploadExam';
import Invigilations from './pages/lecturer/Invigilations';
import LiveMonitoring from './pages/lecturer/LiveMonitoring';
import ExamReport from './pages/lecturer/ExamReport';
import Marking from './pages/lecturer/Marking';
import LecturerUnits from './pages/lecturer/Units';
import QuestionBank from './pages/lecturer/QuestionBank';
import CreateExamFromBank from './pages/lecturer/CreateExamFromBank';
import ProfileSettings from './pages/ProfileSettings';
import FeedbackPage from './pages/FeedbackPage';
import AdminDashboard from './pages/admin/Dashboard';
import AdminUsers from './pages/admin/Users';
import AdminAcademics from './pages/admin/Academics';
import AdminLogin from './pages/admin/Login';
import CODRegister from './pages/cod/Register';
import CODLogin from './pages/cod/Login';
import CODDashboard from './pages/cod/Dashboard';
import CODPerformance from './pages/cod/Performance';
import CODAssignments from './pages/cod/Assignments';
import CODPeople from './pages/cod/People';
import VerifyEmail from './pages/VerifyEmail';
import ResendVerification from './pages/ResendVerification';
import RegistrationPending from './pages/RegistrationPending';
import ForgotPassword from './pages/ForgotPassword';
import ResetPassword from './pages/ResetPassword';
import HelpCenter from './pages/help/HelpCenter';
import HelpArticlePage from './pages/help/HelpArticlePage';
import SupportTicketsPage from './pages/help/SupportTicketsPage';
import SupportTicketDetailPage from './pages/help/SupportTicketDetailPage';
import AdminSupportInbox from './pages/admin/SupportInbox';
import CodAcademicQualityInbox from './pages/cod/AcademicQualityInbox';

function App() {
  return <AuthProvider><BrowserRouter><Routes>
    <Route path="/" element={<Home />} />
    <Route path="/registration-pending" element={<RegistrationPending />} />
    <Route path="/verify-email" element={<VerifyEmail />} />
    <Route path="/resend-verification" element={<ResendVerification />} />
    <Route path="/forgot-password" element={<ForgotPassword />} />
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="/student/register" element={<StudentRegister />} />
    <Route path="/student/login" element={<StudentLogin />} />
    <Route path="/lecturer/register" element={<LecturerRegister />} />
    <Route path="/lecturer/login" element={<LecturerLogin />} />
    <Route path="/cod/register" element={<CODRegister />} />
    <Route path="/cod/login" element={<CODLogin />} />
    <Route path="/admin" element={<Navigate to="/admin/login" replace />} />
    <Route path="/admin/login" element={<AdminLogin />} />
    <Route element={<ProtectedRoute roles={['STUDENT', 'LECTURER', 'COD', 'ADMIN']} />}>
      <Route path="/account/profile" element={<ProfileSettings />} />
      <Route path="/feedback" element={<FeedbackPage />} />
      <Route path="/help" element={<HelpCenter />} />
      <Route path="/help/articles/:slug" element={<HelpArticlePage />} />
      <Route path="/help/tickets" element={<SupportTicketsPage />} />
      <Route path="/help/tickets/:ticketId" element={<SupportTicketDetailPage />} />
    </Route>
    <Route element={<ProtectedRoute roles={['STUDENT']} />}>
      <Route path="/student/dashboard" element={<StudentDashboard />} />
      <Route path="/student/units" element={<MyUnits />} />
      <Route path="/student/exams" element={<MyExams />} />
      <Route path="/student/results" element={<StudentResults />} />
      <Route path="/student/results/:attemptId/review" element={<ExamReview />} />
      <Route path="/student/exams/:examId/take" element={<TakeExam />} />
    </Route>
    <Route element={<ProtectedRoute roles={['LECTURER']} />}>
      <Route path="/lecturer/dashboard" element={<LecturerDashboard />} />
      <Route path="/lecturer/units" element={<LecturerUnits />} />
      <Route path="/lecturer/units/:programmeUnitId/question-bank" element={<QuestionBank />} />
      <Route path="/lecturer/units/:programmeUnitId/create-exam" element={<CreateExamFromBank />} />
      <Route path="/lecturer/marking" element={<Marking />} />
      <Route path="/lecturer/exams/:examId/mark" element={<Marking />} />
      <Route path="/lecturer/upload-exam" element={<UploadExam />} />
      <Route path="/lecturer/invigilations" element={<Invigilations />} />
      <Route path="/lecturer/exams/:examId/monitor" element={<LiveMonitoring />} />
      <Route path="/lecturer/exams/:examId/report" element={<ExamReport />} />
    </Route>
    <Route element={<ProtectedRoute roles={['COD']} />}>
      <Route path="/cod/dashboard" element={<CODDashboard />} />
      <Route path="/cod/performance" element={<CODPerformance />} />
      <Route path="/cod/assignments" element={<CODAssignments />} />
      <Route path="/cod/people" element={<CODPeople />} />
      <Route path="/cod/academic-quality" element={<CodAcademicQualityInbox />} />
    </Route>
    <Route element={<ProtectedRoute roles={['ADMIN']} />}>
      <Route path="/admin/dashboard" element={<AdminDashboard />} />
      <Route path="/admin/users" element={<AdminUsers />} />
      <Route path="/admin/academics" element={<AdminAcademics />} />
      <Route path="/admin/support" element={<AdminSupportInbox />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></BrowserRouter></AuthProvider>;
}
export default App;
