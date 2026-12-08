import React, { useCallback, useEffect, useRef, useState } from 'react';
import useWebSocket from 'react-use-websocket';
import PostCard from './PostCard';
import './Post.css';
import { websocketUrl } from '../../api/axios';
import { fetchContentPage, findRemoved, schedulePresenceCheck } from './contentSync';

function mergePosts(existing, incoming) {
  const posts = new Map(existing.map(post => [post.id, post]));
  incoming.forEach(post => posts.set(post.id, post));
  return [...posts.values()].sort((a, b) => b.id - a.id);
}

export default function AllPosts() {
  const [posts, setPosts] = useState([]);
  const [next, setNext] = useState();
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [connectionCount, setConnectionCount] = useState(0);
  const syncedHead = useRef(null);
  const loadedIds = useRef([]);
  const deleted = useRef(new Set());
  loadedIds.current = posts.map(post => post.id);

  const removePosts = useCallback((ids) => {
    ids.forEach(id => deleted.current.add(id));
    setPosts(current => current.filter(post => !deleted.current.has(post.id)));
  }, []);

  const addPosts = useCallback((incoming) => {
    setPosts(current => mergePosts(current, incoming.filter(post => !deleted.current.has(post.id))));
  }, []);

  useEffect(() => schedulePresenceCheck('/api/posts/presence/', loadedIds, removePosts), [removePosts]);

  useWebSocket(websocketUrl('/ws/homepage/'), {
    shouldReconnect: () => true,
    onOpen: () => setConnectionCount(count => count + 1),
    onMessage: ({ data }) => {
      const post = JSON.parse(data);
      if (post.deleted_id !== undefined) removePosts([post.deleted_id]);
      else addPosts([post]);
    },
  });

  useEffect(() => {
    const controller = new AbortController();
    const anchor = syncedHead.current;
    const previousIds = loadedIds.current;

    async function refresh() {
      let cursor;
      let head = anchor;
      try {
        do {
          const { results, cursor: followingCursor } = await fetchContentPage('/api/posts/', {
            params: { cursor },
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;

          addPosts(results);
          if (!cursor) {
            head = Math.max(anchor ?? 0, results[0]?.id ?? 0);
            setNext(current => current === undefined ? followingCursor : current);
          }
          cursor = followingCursor;
          if (anchor === null || results.some(post => post.id <= anchor)) break;
        } while (cursor && !controller.signal.aborted);
        const removed = await findRemoved('/api/posts/presence/', previousIds, controller.signal);
        if (!controller.signal.aborted) {
          if (removed.length) removePosts(removed);
          syncedHead.current = head;
          setError('');
        }
      } catch {
        if (!controller.signal.aborted) setError('Could not refresh the public wall.');
      }
    }

    // Fetch before the socket connects, then catch up after a connection opens.
    refresh();
    return () => controller.abort();
  }, [connectionCount, addPosts, removePosts]);

  async function loadMore() {
    setLoadingMore(true);
    try {
      const { results, cursor: followingCursor } = await fetchContentPage('/api/posts/', { params: { cursor: next } });
      addPosts(results);
      setNext(followingCursor);
      setError('');
    } catch {
      setError('Could not load more opinions. Please try again.');
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <section aria-labelledby="wall-title">
      <header className="app-page-header">
        <h1 id="wall-title">Public Wall</h1>
        <p>Read and respond to anonymous opinions from the community.</p>
      </header>
      <div className="post-feed">
        {posts.map(post => <PostCard key={post.id} post={post} />)}
        {error && <p className="app-surface post-empty" role="status">{error}</p>}
        {!posts.length && !error && (
          <p className="app-surface post-empty">{next === undefined ? 'Loading opinions…' : 'No opinions have been posted yet.'}</p>
        )}
        {next && (
          <div>
            <button className="app-primary" onClick={loadMore} disabled={loadingMore}>
              {loadingMore ? 'Loading…' : 'Load more opinions'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
