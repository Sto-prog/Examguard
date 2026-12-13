import { useState } from 'react';
import { Check, Copy, Eye, EyeOff, KeyRound, Send, Share2 } from 'lucide-react';
import { examService } from '../../services/exams';

interface ExamAccessKeyPanelProps {
  examId: string;
  examTitle: string;
  unitCode: string;
  unitName?: string;
  startsAt?: string;
  endsAt?: string;
  initialKey?: string | null;
  initialSharedAt?: string | null;
  compact?: boolean;
  onShared?: (result: { accessKey: string; sharedCount: number; sharedAt: string }) => void;
}

export default function ExamAccessKeyPanel({
  examId,
  examTitle,
  unitCode,
  unitName,
  startsAt,
  endsAt,
  initialKey,
  initialSharedAt,
  compact = false,
  onShared,
}: ExamAccessKeyPanelProps) {
  const [accessKey, setAccessKey] = useState<string | null>(initialKey ?? null);
  const [revealed, setRevealed] = useState(!compact);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [sharedInfo, setSharedInfo] = useState<string>(
    initialSharedAt ? `Shared via system (${new Date(initialSharedAt).toLocaleString()})` : '',
  );
  const [error, setError] = useState('');

  async function copyRawKey() {
    if (!accessKey) return;
    try {
      await navigator.clipboard.writeText(accessKey);
      setCopiedKey(true);
      window.setTimeout(() => setCopiedKey(false), 2200);
    } catch {
      setError('Unable to access clipboard. Highlight and copy the key manually.');
    }
  }

  async function copyExternalInvite() {
    if (!accessKey) return;
    const schedule =
      startsAt && endsAt
        ? `\nWindow: ${new Date(startsAt).toLocaleString()} – ${new Date(endsAt).toLocaleTimeString()}`
        : '';
    const invite = [
      `ExamGuard Examination Access Key`,
      `Unit: ${unitCode}${unitName ? ` — ${unitName}` : ''}`,
      `Paper: ${examTitle}${schedule}`,
      `Access Key: ${accessKey}`,
      `Enter this key on ExamGuard to unlock and start the examination.`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(invite);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2500);
    } catch {
      setError('Unable to access clipboard. Copy the access key above to share.');
    }
  }

  async function shareViaSystem() {
    setSharing(true);
    setError('');
    try {
      const res = await examService.shareExamPasscode(examId);
      setAccessKey(res.accessKey);
      setRevealed(true);
      setSharedInfo(
        res.sharedCount > 0
          ? `Sent via ExamGuard to ${res.sharedCount} registered student${res.sharedCount === 1 ? '' : 's'}`
          : 'Key active (0 confirmed students in your unit allocation yet)',
      );
      onShared?.({
        accessKey: res.accessKey,
        sharedCount: res.sharedCount,
        sharedAt: res.sharedAt,
      });
    } catch (e) {
      setError((e as Error).message || 'Unable to share examination key.');
    } finally {
      setSharing(false);
    }
  }

  const displayKey = accessKey
    ? revealed
      ? accessKey
      : 'EG-••••-••••'
    : 'Not generated yet';

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
        padding: compact ? '0.65rem 0.85rem' : '1rem 1.15rem',
        borderRadius: '0.75rem',
        border: '1px solid var(--border, rgba(148, 163, 184, 0.28))',
        background: 'var(--surface-elevated, rgba(37, 99, 235, 0.05))',
        marginTop: compact ? '0.5rem' : 0,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <KeyRound size={16} />
          <small style={{ fontWeight: 600 }}>Exam Access Key:</small>
          <code
            style={{
              fontFamily: 'monospace',
              fontSize: compact ? '0.92rem' : '1.05rem',
              fontWeight: 700,
              letterSpacing: '0.08em',
              padding: '0.2rem 0.55rem',
              borderRadius: '0.4rem',
              background: 'var(--surface, rgba(15, 23, 42, 0.08))',
            }}
          >
            {displayKey}
          </code>
          {accessKey && (
            <button
              type="button"
              className="icon-button"
              onClick={() => setRevealed((v) => !v)}
              title={revealed ? 'Hide access key' : 'Show access key'}
              aria-label={revealed ? 'Hide access key' : 'Show access key'}
            >
              {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          {accessKey && (
            <>
              <button
                type="button"
                className="small-button small-button-ghost"
                onClick={() => void copyRawKey()}
              >
                {copiedKey ? <Check size={14} /> : <Copy size={14} />}
                {copiedKey ? 'Key copied' : 'Copy key'}
              </button>
              <button
                type="button"
                className="small-button small-button-ghost"
                onClick={() => void copyExternalInvite()}
                title="Copy full exam invitation with schedule and key for WhatsApp, Telegram, or email"
              >
                {copiedInvite ? <Check size={14} /> : <Share2 size={14} />}
                {copiedInvite ? 'Invite copied' : 'Copy for external share'}
              </button>
            </>
          )}
          <button
            type="button"
            className="small-button"
            disabled={sharing}
            onClick={() => void shareViaSystem()}
            title="Send this key via ExamGuard notifications to registered students in your unit"
          >
            <Send size={14} />
            {sharing ? 'Sharing…' : 'Share via system'}
          </button>
        </div>
      </div>

      {sharedInfo && <small style={{ opacity: 0.85 }}>{sharedInfo}</small>}
      {error && (
        <small className="form-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
