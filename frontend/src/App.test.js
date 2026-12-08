import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import api from './api/axios';
import AllPosts from './components/Post/AllPosts';
import CreatePost from './components/Post/CreatePost';

const mockSockets = new Map();

jest.mock('./api/axios', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
  websocketUrl: path => path,
}));
jest.mock('react-use-websocket', () => (url, options, enabled = true) => {
  if (enabled) mockSockets.set(url, options);
});
jest.mock('react-time-ago', () => () => null);
jest.mock('sweetalert2', () => ({ fire: jest.fn() }));

const post = { id: 1, post_content: 'An opinion', created_at: '2026-01-01T00:00:00Z' };
const reply = { id: 9, post: 1, parent: null, comment_content: 'A helpful reply' };

beforeEach(() => {
  mockSockets.clear();
  jest.clearAllMocks();
});

test('merges an opinion received by both WebSocket and REST', async () => {
  let resolveFeed;
  api.get.mockReturnValueOnce(new Promise(resolve => { resolveFeed = resolve; }));
  render(<AllPosts />);

  act(() => mockSockets.get('/ws/homepage/').onMessage({ data: JSON.stringify(post) }));
  await act(async () => resolveFeed({ data: { results: [post], next: null } }));

  expect(screen.getAllByText(post.post_content)).toHaveLength(1);
  expect(api.get).toHaveBeenCalledTimes(1);
  expect(mockSockets.has('/ws/post/1/')).toBe(false);
});

test('loads comments on demand and renders one copy after REST and WebSocket delivery', async () => {
  api.get.mockImplementation(path => Promise.resolve({
    data: path === '/api/posts/' ? { results: [post], next: null } : { results: [], next: null },
  }));
  let resolveSubmission;
  api.post.mockReturnValue(new Promise(resolve => { resolveSubmission = resolve; }));
  render(<AllPosts />);

  await screen.findByText(post.post_content);
  expect(api.get).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByRole('button', { name: 'Comment', exact: true }));
  await waitFor(() => expect(api.get).toHaveBeenCalledWith('/api/comments/1/', expect.anything()));

  fireEvent.change(screen.getByPlaceholderText('Add a comment…'), { target: { value: reply.comment_content } });
  fireEvent.click(screen.getByRole('button', { name: 'Post', exact: true }));
  act(() => mockSockets.get('/ws/post/1/').onMessage({ data: JSON.stringify(reply) }));
  await act(async () => resolveSubmission({ data: reply }));

  expect(api.post).toHaveBeenCalledTimes(1);
  expect(screen.getAllByText(reply.comment_content)).toHaveLength(1);
});

test('a live deletion wins over an earlier feed response', async () => {
  let resolveFeed;
  api.get.mockReturnValueOnce(new Promise(resolve => { resolveFeed = resolve; }));
  render(<AllPosts />);
  const socket = mockSockets.get('/ws/homepage/');
  act(() => socket.onMessage({ data: JSON.stringify(post) }));
  expect(screen.getByText(post.post_content)).toBeInTheDocument();
  act(() => socket.onMessage({ data: JSON.stringify({ deleted_id: post.id }) }));
  await act(async () => resolveFeed({ data: { results: [post], next: null } }));
  expect(screen.queryByText(post.post_content)).not.toBeInTheDocument();
});

test('reconnecting removes a previously loaded post if the delete event was missed', async () => {
  api.get.mockResolvedValueOnce({ data: { results: [post], next: null } });
  render(<AllPosts />);
  await screen.findByText(post.post_content);

  api.get.mockResolvedValueOnce({ data: { results: [], next: null } });
  api.get.mockResolvedValueOnce({ data: { ids: [] } });
  act(() => mockSockets.get('/ws/homepage/').onOpen());
  await waitFor(() => expect(screen.queryByText(post.post_content)).not.toBeInTheDocument());
});

test('an incoming comment preserves focus on an existing reply button', async () => {
  api.get.mockImplementation(path => Promise.resolve({
    data: { results: path === '/api/posts/' ? [post] : [reply], next: null },
  }));
  render(<AllPosts />);
  await screen.findByText(post.post_content);
  fireEvent.click(screen.getByRole('button', { name: 'View comments' }));
  const replyButton = await screen.findByRole('button', { name: 'Reply', exact: true });
  replyButton.focus();
  act(() => mockSockets.get('/ws/post/1/').onMessage({
    data: JSON.stringify({ ...reply, id: 10, comment_content: 'A new comment' }),
  }));
  expect(screen.getByText('A new comment')).toBeInTheDocument();
  expect(replyButton).toHaveFocus();
});

test('loads an older page of comments on demand', async () => {
  const older = { ...reply, id: 8, comment_content: 'An older comment' };
  api.get.mockImplementation((path, options) => {
    if (path === '/api/posts/') return Promise.resolve({ data: { results: [post], next: null } });
    if (options.params.cursor) return Promise.resolve({ data: { results: [older], next: null } });
    return Promise.resolve({ data: { results: [reply], next: '?cursor=older' } });
  });
  render(<AllPosts />);
  await screen.findByText(post.post_content);
  fireEvent.click(screen.getByRole('button', { name: 'View comments' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Load older comments' }));
  expect(await screen.findByText(older.comment_content)).toBeInTheDocument();
  expect(screen.getByText(reply.comment_content)).toBeInTheDocument();
});

test('sends an opinion report from the public wall', async () => {
  api.get.mockResolvedValue({ data: { results: [post], next: null } });
  api.post.mockResolvedValue({});
  render(<AllPosts />);
  fireEvent.click(await screen.findByRole('button', { name: 'Report opinion' }));
  fireEvent.change(screen.getByLabelText('Why are you reporting this?'), {
    target: { value: 'Contains identifying details' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send report' }));
  expect(await screen.findByText('Report sent for review.')).toBeInTheDocument();
  expect(api.post).toHaveBeenCalledWith('/api/posts/1/reports/', { reason: 'Contains identifying details' });
});

test('reuses the submission ID when the first response is lost', async () => {
  const key = 'pendingOpinionId';
  const original = Object.getOwnPropertyDescriptor(window, 'crypto');
  const submissionId = '2570bd06-da06-48eb-9278-c347250b0c06';
  const randomUUID = jest.fn(() => submissionId);
  Object.defineProperty(window, 'crypto', { value: { randomUUID }, configurable: true });
  api.post.mockRejectedValueOnce(new Error('Connection interrupted'));
  api.get.mockRejectedValueOnce({ response: { status: 404 } });
  api.post.mockResolvedValueOnce({ data: { submission_id: submissionId } });
  api.get.mockResolvedValueOnce({ data: { status: 'published', message: 'Published' } });

  try {
    render(<CreatePost />);
    fireEvent.change(screen.getByLabelText('Your opinion'), { target: { value: 'An opinion' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit opinion' }));
    await screen.findByText(/No active review was found/);
    expect(sessionStorage.getItem(key)).toBe(submissionId);
    fireEvent.click(screen.getByRole('button', { name: 'Submit opinion' }));
    await screen.findByText('Published');
    expect(api.post.mock.calls.map(([, payload]) => payload.submission_id)).toEqual([submissionId, submissionId]);
    expect(randomUUID).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(key)).toBeNull();
  } finally {
    sessionStorage.removeItem(key);
    if (original) Object.defineProperty(window, 'crypto', original);
    else delete window.crypto;
  }
});

test('shows an unavailable feed status when the host serves the app page instead of JSON', async () => {
  api.get.mockResolvedValue({ data: '<!doctype html><title>UnSaid</title>' });
  render(<AllPosts />);
  expect(await screen.findByText('Could not refresh the public wall.')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Public Wall' })).toBeInTheDocument();
});
