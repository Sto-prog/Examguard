import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './components/shared/AuthContext';
import ProtectedRoute from './components/shared/ProtectedRoute';
import Home from './pages/Home';
import StudentRegister from './pages/student/Register';
import StudentLogin from './pages/student/Login';
import StudentDashboard from './pages/student/Dashboard';
import MyUnits from './pages/student/MyUnits';
import MyExams from './pages/student/MyExams';
import TakeExam from './pages/student/TakeExam';
import LecturerRegister from './pages/lecturer/Register';
import LecturerLogin from './pages/lecturer/Login';
import LecturerDashboard from './pages/lecturer/Dashboard';
import UploadExam from './pages/lecturer/UploadExam';
import Invigilations from './pages/lecturer/Invigilations';
import LiveMonitoring from './pages/lecturer/LiveMonitoring';
import ExamReport from './pages/lecturer/ExamReport';
import AdminDashboard from './pages/admin/Dashboard';
import AdminLogin from './pages/admin/Login';

function App() {
  return <AuthProvider><BrowserRouter><Routes>
    <Route path="/" element={<Home />} />
    <Route path="/student/register" element={<StudentRegister />} />
    <Route path="/student/login" element={<StudentLogin />} />
    <Route path="/lecturer/register" element={<LecturerRegister />} />
    <Route path="/lecturer/login" element={<LecturerLogin />} />
    <Route path="/admin/login" element={<AdminLogin />} />
    <Route element={<ProtectedRoute roles={['STUDENT']} />}>
      <Route path="/student/dashboard" element={<StudentDashboard />} />
      <Route path="/student/units" element={<MyUnits />} />
      <Route path="/student/exams" element={<MyExams />} />
      <Route path="/student/exams/:examId/take" element={<TakeExam />} />
    </Route>
    <Route element={<ProtectedRoute roles={['LECTURER']} />}>
      <Route path="/lecturer/dashboard" element={<LecturerDashboard />} />
      <Route path="/lecturer/upload-exam" element={<UploadExam />} />
      <Route path="/lecturer/invigilations" element={<Invigilations />} />
      <Route path="/lecturer/exams/:examId/monitor" element={<LiveMonitoring />} />
      <Route path="/lecturer/exams/:examId/report" element={<ExamReport />} />
    </Route>
    <Route element={<ProtectedRoute roles={['ADMIN']} />}><Route path="/admin/dashboard" element={<AdminDashboard />} /></Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></BrowserRouter></AuthProvider>;
}
export default App;
