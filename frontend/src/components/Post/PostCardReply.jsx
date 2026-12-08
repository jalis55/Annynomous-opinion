import React, { useState, useRef, useCallback, useEffect, useMemo } from 'react';
import Swal from 'sweetalert2';
import useWebSocket from 'react-use-websocket';
import api, { websocketUrl } from '../../api/axios';
import './PostCardReply.css';
import ReportContent from './ReportContent';
import { fetchContentPage, findRemoved, schedulePresenceCheck } from './contentSync';

function mergeComments(existing, incoming) {
    const comments = [...existing];
    for (const comment of incoming) {
        let start = 0;
        let end = comments.length;
        while (start < end) {
            const middle = Math.floor((start + end) / 2);
            if (comments[middle].id > comment.id) start = middle + 1;
            else end = middle;
        }
        comments.splice(start, comments[start]?.id === comment.id ? 1 : 0, comment);
    }
    return comments;
}

function buildCommentTree(comments) {
    const nodes = new Map(comments.map(comment => [comment.id, { ...comment, replies: [] }]));
    const roots = [];
    for (const node of nodes.values()) {
        const parent = node.parent < node.id ? nodes.get(node.parent) : null;
        if (parent) parent.replies.push(node);
        else roots.push(node);
    }
    return roots;
}

function CommentItem({ comment, img, onReply, isNested = false }) {
    return (
        <div className={`pc-comment-item${isNested ? ' nested' : ''}`}>
            <img className="pc-comment-avatar" src={img} alt="" />
            <div className="pc-comment-body">
                <div className="pc-bubble">{comment.comment_content}</div>
                <div className="pc-comment-meta">
                    {!isNested && comment.parent == null && (
                        <button type="button" className="pc-reply-link" onClick={() => onReply(comment.id)}>
                            Reply
                        </button>
                    )}
                    <ReportContent postId={comment.post} commentId={comment.id} />
                </div>
                {comment.replies.length > 0 && (
                    <div className="pc-nested-replies">
                        {comment.replies.map(reply => (
                            <CommentItem key={reply.id} comment={reply} img={img} onReply={onReply} isNested />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

const PostCardReply = ({ id, img }) => {
    const textAreaRef = useRef(null);
    const [textAreaVal, setTextAreaVal] = useState("");
    const [comments, setComments] = useState([]);
    const replies = useMemo(() => buildCommentTree(comments), [comments]);
    const [replyingTo, setReplyingTo] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [showInput, setInput] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [showHideReply, setShowHideReply] = useState(false);
    const [connectionCount, setConnectionCount] = useState(0);

    const [next, setNext] = useState();
    const [loadingMore, setLoadingMore] = useState(false);
    const syncedHead = useRef(null);
    const loadedIds = useRef([]);
    const deleted = useRef(new Set());
    loadedIds.current = comments.map(comment => comment.id);

    const addComments = useCallback((incoming) => {
        setComments(current => mergeComments(current, incoming.filter(comment => !deleted.current.has(comment.id))));
    }, []);

    const removeComments = useCallback((ids) => {
        ids.forEach(commentId => deleted.current.add(commentId));
        setComments(current => current.filter(comment => !deleted.current.has(comment.id)));
    }, []);

    useEffect(() => {
        if (showHideReply) {
            return schedulePresenceCheck(`/api/comments/${id}/presence/`, loadedIds, removeComments);
        }
    }, [id, showHideReply, removeComments]);

    useWebSocket(websocketUrl(`/ws/post/${id}/`), {
        onMessage: ({ data }) => {
            const comment = JSON.parse(data);
            if (comment.deleted_id !== undefined) removeComments([comment.deleted_id]);
            else addComments([comment]);
        },
        shouldReconnect: () => true,
        onOpen: () => setConnectionCount(count => count + 1),
    }, showHideReply);

    useEffect(() => {
        if (!showHideReply) return;
        const controller = new AbortController();
        const { signal } = controller;
        const anchor = syncedHead.current;
        const previousIds = loadedIds.current;
        setLoading(true);
        setError(null);

        async function refresh() {
            let cursor;
            let head = anchor;
            try {
                do {
                    const { results, cursor: followingCursor } = await fetchContentPage(`/api/comments/${id}/`, { params: { cursor }, signal });
                    if (signal.aborted) return;
                    addComments(results);
                    if (!cursor) {
                        head = Math.max(anchor ?? 0, results[0]?.id ?? 0);
                        setNext(current => current === undefined ? followingCursor : current);
                    }
                    cursor = followingCursor;
                    if (anchor === null || results.some(comment => comment.id <= anchor)) break;
                } while (cursor);
                const removed = await findRemoved(`/api/comments/${id}/presence/`, previousIds, signal);
                if (signal.aborted) return;
                if (removed.length) removeComments(removed);
                syncedHead.current = head;
            } catch {
                if (!signal.aborted) setError('Could not refresh comments.');
            } finally {
                if (!signal.aborted) setLoading(false);
            }
        }

        refresh();
        return () => controller.abort();
    }, [id, showHideReply, connectionCount, addComments, removeComments]);

    async function loadMore() {
        setLoadingMore(true);
        setError(null);
        try {
            const { results, cursor: followingCursor } = await fetchContentPage(`/api/comments/${id}/`, { params: { cursor: next } });
            addComments(results);
            setNext(followingCursor);
        } catch {
            setError('Could not load more comments.');
        } finally {
            setLoadingMore(false);
        }
    }

    useEffect(() => {
        if (deleted.current.has(replyingTo)) {
            setReplyingTo(null);
            setTextAreaVal('');
            setInput(false);
        }
    }, [comments, replyingTo]);

    // 3. Auto-resize textarea
    useEffect(() => {
        if (textAreaRef.current) {
            textAreaRef.current.style.height = 'auto';
            textAreaRef.current.style.height = textAreaRef.current.scrollHeight + 'px';
        }
    }, [textAreaVal]);

    const handleCancelButton = () => {
        setTextAreaVal('');
        setInput(false);
        setReplyingTo(null);
    };

    const handleReply = async (parentId = null) => {
        if (!textAreaVal.trim() || isSubmitting || deleted.current.has(parentId)) return;
        setIsSubmitting(true);
        try {
            const { data } = await api.post('/api/comments/add/', {
                comment_content: textAreaVal,
                post: id,
                parent: parentId
            });

            addComments([data]);
            setShowHideReply(true);
            setTextAreaVal('');
            setInput(false);
            setReplyingTo(null);

            Swal.fire({
                title: 'Success!',
                text: 'Your reply has been posted!',
                icon: 'success',
                timer: 1500,
                showConfirmButton: false,
            });
        } catch (err) {
            console.error('Error:', err);
            Swal.fire({
                title: err.response?.data?.code === 'content_rejected' ? 'Comment rejected' : 'Could not post comment',
                text: err.response?.data?.message || err.response?.data?.parent?.[0] || err.response?.data?.detail || 'Please try again.',
                icon: 'error',
                confirmButtonText: 'OK'
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    function beginReply(commentId) {
        setReplyingTo(commentId);
        setInput(true);
        setTextAreaVal('');
        setTimeout(() => textAreaRef.current?.focus(), 50);
    }

    return (
        <div className="pc-reply-root">

            {/* Comment toggle button */}
            <div className="comment-actions">
                <button
                    className="pc-comment-btn"
                    onClick={() => {
                        setInput(prev => !prev);
                        if (!showInput) setShowHideReply(true);
                        setReplyingTo(null);
                    }}
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                    </svg>
                    Comment
                </button>
            </div>

            {/* Input panel */}
            <div className={`pc-input-panel${showInput ? ' open' : ''}`}>

                {/* Replying-to badge */}
                {replyingTo && (
                    <div className="pc-replying-badge">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="9 14 4 9 9 4" />
                            <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                        </svg>
                        Replying to comment
                        <button
                            onClick={() => setReplyingTo(null)}
                            style={{
                                background: 'none', border: 'none', color: '#1877f2',
                                cursor: 'pointer', fontSize: '14px', padding: '0 0 0 2px',
                                fontWeight: 700, lineHeight: 1
                            }}
                            title="Cancel reply"
                        >×</button>
                    </div>
                )}

                <div className="pc-input-row">
                    <img className="pc-avatar" src={img} alt="Avatar" />
                    <div className="pc-textarea-wrap">
                        <textarea
                            className="pc-textarea"
                            placeholder={replyingTo ? 'Write a reply…' : 'Add a comment…'}
                            value={textAreaVal}
                            onChange={(e) => setTextAreaVal(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey && textAreaVal.trim()) {
                                    e.preventDefault();
                                    handleReply(replyingTo);
                                }
                            }}
                            rows={1}
                            maxLength={1000}
                            ref={textAreaRef}
                            disabled={isSubmitting}
                        />
                    </div>
                </div>

                <div className="pc-actions-row">
                    <button
                        className="pc-btn-cancel"
                        onClick={handleCancelButton}
                        disabled={isSubmitting}
                    >
                        Cancel
                    </button>
                    <button
                        className="pc-btn-post"
                        onClick={() => handleReply(replyingTo)}
                        disabled={textAreaVal.trim() === '' || isSubmitting}
                    >
                        {isSubmitting ? (
                            <><span className="pc-spinner" />Checking…</>
                        ) : (
                            <>
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                    <line x1="22" y1="2" x2="11" y2="13" />
                                    <polygon points="22 2 15 22 11 13 2 9 22 2" />
                                </svg>
                                {replyingTo ? 'Reply' : 'Post'}
                            </>
                        )}
                    </button>
                </div>
            </div>

            {/* Comments list */}
            <div className="pc-comments-section">
                    <button
                        className="pc-view-btn"
                        onClick={() => setShowHideReply(val => !val)}
                        aria-expanded={showHideReply}
                    >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                            {showHideReply
                                ? <polyline points="18 15 12 9 6 15" />
                                : <polyline points="6 9 12 15 18 9" />
                            }
                        </svg>
                        {showHideReply ? 'Hide comments' : 'View comments'}
                    </button>

                {replies.length > 0 && showHideReply && replies.map((reply) => (
                    <CommentItem key={reply.id} comment={reply} img={img} onReply={beginReply} />
                ))}

                {showHideReply && next && (
                    <button type="button" className="pc-view-btn" onClick={loadMore} disabled={loadingMore || loading}>
                        {loadingMore ? 'Loading…' : 'Load older comments'}
                    </button>
                )}
                {showHideReply && loading && <div className="pc-loading" role="status">Loading comments…</div>}
                {showHideReply && error && <div className="pc-error" role="status">{error}</div>}
                {showHideReply && replies.length === 0 && !loading && !error && (
                    <div className="pc-no-comments">No comments yet</div>
                )}
            </div>

        </div>
    );
};

export default PostCardReply;