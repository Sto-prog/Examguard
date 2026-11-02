import { useEffect, useState } from 'react';
import { Check, Info } from 'lucide-react';
import { examService, type StudentUnit } from '../../services/exams';
import AppShell from '../../components/shared/AppShell';

export default function MyUnits() {
  const [units, setUnits] = useState<StudentUnit[]>([]); const [selected, setSelected] = useState<string[]>([]); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  async function load() { try { const result = await examService.studentUnits(); setUnits(result); setSelected(result.filter((item) => item.status === 'CONFIRMED').map((item) => item.programmeUnitId)); } catch (e) { setError((e as Error).message); } }
  useEffect(() => { void load(); }, []);
  function toggle(id: string) { setSelected((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]); }
  async function confirm() { setBusy(true); setError(''); setSuccess(''); try { await examService.confirmUnits(selected); setSuccess('Your unit selections have been submitted successfully.'); await load(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  return <AppShell title="My registered units" subtitle="Review and confirm the units assigned to your programme and year.">
    <div className="notice"><Info size={18} /> Select the units you are undertaking. Changes are saved to your student record.</div>
    {error && <p className="form-error">{error}</p>}{success && <p className="form-success">{success}</p>}
    <section className="content-card"><div className="section-heading"><div><h2>Programme units</h2><p>{selected.length} unit(s) selected</p></div></div>
      {units.length ? <div className="unit-grid">{units.map((item) => <label className={`unit-option ${selected.includes(item.programmeUnitId) ? 'unit-selected' : ''}`} key={item.programmeUnitId}><input type="checkbox" checked={selected.includes(item.programmeUnitId)} onChange={() => toggle(item.programmeUnitId)} /><span className="unit-check"><Check size={15} /></span><span><strong>{item.unit.code}</strong><small>{item.unit.name}</small></span><em>{item.semester?.name ?? 'Programme unit'}</em></label>)}</div> : <div className="empty-state">No curriculum units have been assigned to your programme and year. Contact the academic administrator.</div>}
      <div className="form-actions"><button type="button" className="primary-button" disabled={busy || !units.length || !selected.length} onClick={() => void confirm()}>{busy ? 'Saving…' : 'Confirm selected units'}</button></div>
      <button type="button" className="link-button" onClick={() => setError('If your curriculum is incorrect, contact your department or institution administrator to update your official programme-unit allocation.')}>My units are incorrect</button>
    </section>
  </AppShell>;
}
