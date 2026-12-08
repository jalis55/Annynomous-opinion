from unittest.mock import AsyncMock, patch
from urllib.parse import urlsplit
from uuid import uuid4

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .models import Comment, ContentReport, Post


@override_settings(CACHES={"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}})
class PublishingTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.post = Post.objects.create(post_content="An existing opinion.")

    def submit_comment(self, text="  An approved comment.  ", **fields):
        return self.client.post(
            "/api/comments/add/",
            {"post": self.post.pk, "comment_content": text, **fields},
            format="json",
        )

    @patch("api.views.check_content", return_value={"accepted": 0, "sentiment": "negative"})
    def test_rejected_comment_is_never_saved(self, checker):
        self.assertEqual(self.submit_comment().status_code, 422)
        checker.assert_called_once_with("An approved comment.")
        self.assertFalse(Comment.objects.exists())

    @patch("api.views.check_content", return_value=None)
    def test_unavailable_moderation_does_not_save(self, checker):
        self.assertEqual(self.submit_comment().status_code, 503)
        self.assertFalse(Comment.objects.exists())

    @patch("api.views.check_content")
    def test_invalid_parents_are_rejected_before_moderation(self, checker):
        other = Post.objects.create(post_content="Another opinion.")
        foreign = Comment.objects.create(post=other, comment_content="Elsewhere")
        root = Comment.objects.create(post=self.post, comment_content="Root")
        reply = Comment.objects.create(post=self.post, parent=root, comment_content="Reply")
        for parent in (foreign, reply):
            response = self.submit_comment(parent=parent.pk)
            self.assertEqual(response.status_code, 400)
            self.assertIn("parent", response.json())
        checker.assert_not_called()

    @patch("api.views.check_content", return_value={"accepted": 1, "sentiment": "positive"})
    def test_comment_is_saved_even_if_broadcast_fails(self, checker):
        layer = AsyncMock()
        layer.group_send.side_effect = ConnectionError("Redis unavailable")
        with patch("api.signals.get_channel_layer", return_value=layer):
            with self.assertLogs("django.test", level="ERROR"):
                with self.captureOnCommitCallbacks(execute=True):
                    response = self.submit_comment()
                    layer.group_send.assert_not_called()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(Comment.objects.get(pk=response.json()["id"]).comment_content, "An approved comment.")
        layer.group_send.assert_awaited_once()

    @patch("api.throttles.time", return_value=120)
    @patch("api.views.check_content", return_value={"accepted": 1})
    def test_post_is_published_and_shares_throttle_budget(self, checker, clock):
        for _ in range(11):
            response = self.client.post("/api/posts/", {"post_content": "An approved opinion."}, format="json")
            self.assertEqual(response.status_code, 201)
            self.assertEqual(response.json()["status"], "published")
        self.assertEqual(self.submit_comment("   ").status_code, 400)
        response = self.submit_comment()
        self.assertEqual(response.status_code, 429)
        self.assertIn("Retry-After", response)
        self.assertEqual(checker.call_count, 11)
        self.assertEqual(Post.objects.count(), 12)

    @patch("api.views.check_content", side_effect=[{"accepted": 0}, None])
    def test_rejected_and_unavailable_opinions_are_not_published(self, checker):
        for expected in (422, 503):
            response = self.client.post("/api/posts/", {"post_content": "An opinion."}, format="json")
            self.assertEqual(response.status_code, expected)
        self.assertEqual(Post.objects.count(), 1)

    def test_comment_pages_are_bounded_and_keep_parent_ids(self):
        root = Comment.objects.create(post=self.post, comment_content="Root")
        reply = Comment.objects.create(post=self.post, parent=root, comment_content="Reply")
        legacy = Comment.objects.create(post=self.post, parent=reply, comment_content="Legacy nested reply")
        Comment.objects.bulk_create([
            Comment(post=self.post, comment_content="Other comment") for _ in range(28)
        ])
        with self.assertNumQueries(2):
            first = self.client.get(f"/api/comments/{self.post.pk}/").json()
        self.assertEqual(len(first["results"]), 30)
        parents = {item["id"]: item["parent"] for item in first["results"]}
        self.assertEqual(parents[legacy.pk], reply.pk)
        self.assertEqual(parents[reply.pk], root.pk)
        next_url = urlsplit(first["next"])
        second = self.client.get(next_url.path + "?" + next_url.query).json()
        self.assertEqual([item["id"] for item in second["results"]], [root.pk])

    @patch("api.views.check_content", return_value={"accepted": 1})
    def test_submission_retry_reuses_the_published_opinion(self, checker):
        submission_id = str(uuid4())
        payload = {"post_content": "First opinion", "submission_id": submission_id}
        first = self.client.post("/api/posts/", payload, format="json")
        retry = self.client.post("/api/posts/", payload, format="json")
        self.assertEqual(first.status_code, 201)
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(first.json(), retry.json())
        self.assertEqual(retry.json()["submission_id"], submission_id)
        self.assertEqual(
            self.client.get(f"/api/posts/submissions/{submission_id}/").json(), first.json(),
        )
        payload["post_content"] = "Another opinion"
        self.assertEqual(self.client.post("/api/posts/", payload, format="json").status_code, 409)
        checker.assert_called_once_with("First opinion")
        self.assertEqual(Post.objects.count(), 2)

    @patch("api.signals.get_channel_layer")
    def test_delete_events_and_presence_exclude_removed_content(self, channel_layer):
        layer = AsyncMock()
        channel_layer.return_value = layer
        comment = Comment.objects.create(post=self.post, comment_content="Reply")
        post_id, comment_id = self.post.pk, comment.pk
        with self.captureOnCommitCallbacks(execute=True):
            self.post.delete()
            layer.group_send.assert_not_called()
        layer.group_send.assert_any_await("homepage", {"type": "post_deleted", "id": post_id})
        layer.group_send.assert_any_await(
            f"post_{post_id}", {"type": "comment_deleted", "id": comment_id}
        )
        self.assertEqual(self.client.get(f"/api/posts/presence/?id={post_id}").json(), {"ids": []})
        self.assertEqual(
            self.client.get(f"/api/comments/{post_id}/presence/?id={comment_id}").json(), {"ids": []}
        )

    def test_report_must_target_content_on_the_post(self):
        other_post = Post.objects.create(post_content="Another opinion")
        comment = Comment.objects.create(post=other_post, comment_content="A comment")
        path = f"/api/posts/{self.post.pk}/reports/"
        payload = {"comment_id": comment.pk, "reason": "Identifying information"}
        self.assertEqual(self.client.post(path, payload, format="json").status_code, 404)
        response = self.client.post(f"/api/posts/{other_post.pk}/reports/", payload, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(ContentReport.objects.get().comment, comment)

    def test_feed_cursor_stays_stable_when_a_new_post_arrives(self):
        Post.objects.bulk_create([Post(post_content="Earlier opinion") for _ in range(25)])
        first = self.client.get("/api/posts/").json()
        Post.objects.create(post_content="New opinion")
        next_url = urlsplit(first["next"])
        second = self.client.get(next_url.path + "?" + next_url.query).json()
        first_ids = {post["id"] for post in first["results"]}
        second_ids = {post["id"] for post in second["results"]}
        self.assertEqual(len(first_ids), 20)
        self.assertEqual(len(second_ids), 6)
        self.assertFalse(first_ids & second_ids)
