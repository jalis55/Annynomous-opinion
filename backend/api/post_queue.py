from django.conf import settings
from groq import APIError
from redis import Redis
from redis.exceptions import ConnectionError
from rq import Queue, get_current_job
from rq.exceptions import NoSuchJobError
from rq.serializers import JSONSerializer

from genai.helpers import InvalidModerationResponse, check_content

from .models import Post


POST_QUEUE_NAME = "opinion-post-moderation"


def post_queue(*, worker=False):
    if not settings.REDIS_URL:
        raise ConnectionError("Redis is required for post moderation.")

    connection = Redis.from_url(
        settings.REDIS_URL,
        socket_connect_timeout=5,
        socket_timeout=None if worker else 5,
    )
    return Queue(POST_QUEUE_NAME, connection=connection, serializer=JSONSerializer)


def fetch_submission_job(queue, submission_id):
    # Queue.fetch_job removes missing IDs from the queue, which can race an enqueue.
    try:
        job = queue.job_class.fetch(
            str(submission_id), connection=queue.connection, serializer=queue.serializer,
        )
    except NoSuchJobError:
        return None
    return job if job.origin == queue.name else None


def moderate_post(content):
    try:
        result = check_content(content)
    except (APIError, InvalidModerationResponse):
        return {
            "status": "failed",
            "message": "Content moderation is temporarily unavailable. Please try again shortly.",
        }

    if result is None:
        return {
            "status": "failed",
            "message": "Content moderation is unavailable. Set GROQ_API_KEY in backend/.env and restart the worker.",
        }

    if result["accepted"] == 0:
        return {
            "status": "rejected",
            "message": "Your opinion did not meet the community guidelines.",
        }

    post, _ = Post.objects.get_or_create(
        moderation_job_id=get_current_job().id,
        defaults={"post_content": content},
    )
    return {"status": "published", "message": "Your opinion was published.", "post_id": post.pk}
