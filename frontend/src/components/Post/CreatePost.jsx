import React, { useEffect, useState } from 'react';
import Swal from 'sweetalert2';
import api from '../../api/axios';
import './CreatePost.css';

const SUBMISSION_STORAGE_KEY = 'pendingOpinionId';

const CreatePost = () => {
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [submissionId, setSubmissionId] = useState(
    () => sessionStorage.getItem(SUBMISSION_STORAGE_KEY)
  );
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!submissionId) return;

    const controller = new AbortController();
    const deadline = Date.now() + 330_000;
    let timer;

    const finish = (result, { keepRetryId = false } = {}) => {
      if (!keepRetryId) sessionStorage.removeItem(SUBMISSION_STORAGE_KEY);
      setSubmissionId(null);
      setNotice(result);
      if (result.status === 'published') setComment('');
    };

    const checkStatus = async () => {
      try {
        const { data } = await api.get(`/api/posts/submissions/${submissionId}/`, {
          signal: controller.signal,
          timeout: 8000,
        });
        if (controller.signal.aborted) return;
        if (data.status !== 'pending') {
          finish(data);
          return;
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.response?.status === 404) {
          finish({
            status: 'expired',
            message: 'No active review was found. You can submit again using the same submission ID.',
          }, { keepRetryId: true });
          return;
        }
      }

      if (Date.now() >= deadline) {
        finish({
          status: 'failed',
          message: 'We could not confirm the result. You can retry using the same submission ID.',
        }, { keepRetryId: true });
        return;
      }
      timer = setTimeout(checkStatus, 2000);
    };

    checkStatus();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [submissionId]);

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting || submissionId) return;

    if (comment.trim() === '') {
      Swal.fire({
        title: 'Validation Error',
        text: 'Please share your opinion before posting.',
        icon: 'warning',
        confirmButtonText: 'OK',
        confirmButtonColor: '#275842'
      });
      return;
    }

    if (comment.trim().length > 350) {
      Swal.fire({
        icon: "error",
        title: "Character Limit Exceeded",
        text: "Please keep your opinion under 350 characters.",
        confirmButtonColor: '#275842'
      });
      return;
    }

    setIsSubmitting(true);

    try {
      const retryId = sessionStorage.getItem(SUBMISSION_STORAGE_KEY) || window.crypto.randomUUID();
      sessionStorage.setItem(SUBMISSION_STORAGE_KEY, retryId);
      try {
        const { data } = await api.post(
          '/api/posts/',
          { post_content: comment.trim(), submission_id: retryId },
          { timeout: 20000 }
        );
        if (data.status === 'published') {
          sessionStorage.removeItem(SUBMISSION_STORAGE_KEY);
          setComment('');
          setNotice(data);
        } else if (data.status === 'pending' && data.submission_id) {
          setSubmissionId(data.submission_id);
          setNotice(null);
        } else {
          throw new Error('Unexpected submission response.');
        }
      } catch (error) {
        const status = error.response?.status;
        if (!status || status === 502 || status === 504) {
          setSubmissionId(retryId);
          setNotice(null);
          return;
        }
        if (status === 409 || status === 422) sessionStorage.removeItem(SUBMISSION_STORAGE_KEY);
        throw error;
      }
    } catch (error) {
      Swal.fire({
        title: 'Error!',
        text: error.response?.data?.message || error.response?.data?.detail || 'Could not post your opinion. Please try again.',
        icon: 'error',
        confirmButtonText: 'OK',
        confirmButtonColor: '#275842'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isNearLimit = comment.length > 300;
  const isOverLimit = comment.length > 350;


  return (
    <section aria-labelledby="compose-title">
      <header className="app-page-header">
        <h1 id="compose-title">Share an opinion</h1>
        <p>Your opinion appears without an account name after review. Groq processes the text for moderation. Avoid sharing identifying details.</p>
      </header>
      <form className="app-surface cp-card" onSubmit={handleFormSubmit}>
        <label className="cp-label" htmlFor="opinion">Your opinion</label>
        <textarea
          className="cp-textarea"
          id="opinion"
          rows={6}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder="What’s on your mind?"
          aria-describedby={isOverLimit ? 'opinion-count opinion-error' : 'opinion-count'}
          aria-invalid={isOverLimit}
          disabled={isSubmitting || Boolean(submissionId)}
        />

        <div className="cp-form-meta">
          {isOverLimit && <span id="opinion-error">Character limit exceeded</span>}
          <span id="opinion-count" className={isNearLimit ? 'cp-count-limit' : ''}>
            {comment.length} / 350
          </span>
        </div>

        <div role="status">
          {(submissionId || notice) && (
            <p className="cp-notice" data-status={submissionId ? 'pending' : notice.status}>
              {submissionId ? 'Opinion submitted for review.' : notice.message}
            </p>
          )}
        </div>

        <div className="cp-actions">
          <button
            className="app-primary"
            type="submit"
            disabled={isSubmitting || Boolean(submissionId) || !comment.trim() || isOverLimit}
          >
            {isSubmitting ? 'Checking opinion…' : 'Submit opinion'}
          </button>
        </div>
      </form>
    </section>
  );
}

export default CreatePost;
