import { useId, useState } from 'react';
import api from '../../api/axios';

export default function ReportContent({ postId, commentId }) {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');

  async function submit(event) {
    event.preventDefault();
    if (pending || !reason.trim()) return;
    setPending(true);
    setMessage('');
    try {
      await api.post(`/api/posts/${postId}/reports/`, {
        reason: reason.trim(),
        comment_id: commentId,
      });
      setReason('');
      setOpen(false);
      setMessage('Report sent for review.');
    } catch (error) {
      setMessage(error.response?.status === 404
        ? 'This content has already been removed.'
        : 'Could not send the report. Please try again.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="pc-report">
      <button type="button" className="pc-reply-link" aria-expanded={open} onClick={() => setOpen(value => !value)}>
        {open ? 'Close report' : commentId ? 'Report comment' : 'Report opinion'}
      </button>
      {open && (
        <form onSubmit={submit}>
          <label htmlFor={inputId}>Why are you reporting this?</label>
          <textarea
            id={inputId}
            className="pc-textarea"
            maxLength={500}
            value={reason}
            onChange={event => setReason(event.target.value)}
            disabled={pending}
            required
          />
          <button type="submit" className="app-primary" disabled={pending || !reason.trim()}>
            {pending ? 'Sending…' : 'Send report'}
          </button>
        </form>
      )}
      {message && <p role="status">{message}</p>}
    </div>
  );
}
