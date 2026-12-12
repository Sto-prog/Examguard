import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen } from 'lucide-react';
import { Link } from 'react-router-dom';
import AppShell from '../../components/shared/AppShell';
import { api } from '../../services/api';

type TeachingAssignment = { programmeUnitId: string; assignedAt: string; assignedBy: string; programmeUnit: { yearOfStudy: number; programme: { name: string; school: string }; unit: { code: string; name: string }; semester: { name: string; academicYear: string } | null } };
export default function LecturerUnits() {
  const [assignments, setAssignments] = useState<TeachingAssignment[]>([]); const [error, setError] = useState('');
  useEffect(() => { api<TeachingAssignment[]>('/lecturers/me/units').then(setAssignments).catch((e: Error) => setError(e.message)); }, []);
  return <AppShell title="My teaching units" subtitle="Open a unit to manage its question bank and build examinations.">
    {error && <p className="form-error">{error}</p>}
    {assignments.length ? <div className="teaching-unit-cards">{assignments.map((assignment) => { const offering = assignment.programmeUnit; const semesterNo = offering.semester?.name.match(/(\d+)/)?.[1] ?? '—'; return <article className="content-card teaching-unit-card" key={assignment.programmeUnitId}><div className="teaching-unit-period">Year {offering.yearOfStudy}<span aria-hidden="true">·</span> {offering.semester ? `Semester ${semesterNo}` : "Semester not set"}</div><span className="teaching-unit-school">{offering.programme.school}</span><h2>{offering.unit.code}</h2><h3>{offering.unit.name}</h3><p>{offering.programme.name}</p><small>{offering.semester?.academicYear ?? 'Academic year not specified'} · Assigned by {assignment.assignedBy} · {new Date(assignment.assignedAt).toLocaleDateString()}</small><Link className="primary-button" to={`/lecturer/units/${assignment.programmeUnitId}/question-bank`}>Open question bank <ArrowRight size={16}/></Link></article>; })}</div> : <div className="empty-state"><BookOpen size={26}/>No units have been allocated to you yet. Your COD needs to assign your teaching units before you can build a question bank.</div>}
  </AppShell>;
}
