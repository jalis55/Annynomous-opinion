import React from 'react';
import PostCardReply from './PostCardReply';
import PostCardBody from './PostCardBody';
import ReportContent from './ReportContent';
import anonym from '../../images/anonym.png';

export default function PostCard({ post }) {
  return (
    <article className="app-surface comment-card">
      <PostCardBody img={anonym} post={post.post_content} created_at={post.created_at} />
      <PostCardReply img={anonym} id={post.id} />
      <ReportContent postId={post.id} />
    </article>
  );
}
