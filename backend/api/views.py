from uuid import uuid4

from redis.exceptions import RedisError
from rq.exceptions import NoSuchJobError
from rq.job import JobStatus
from groq import APIError
from rest_framework import generics, status
from rest_framework.pagination import CursorPagination
from rest_framework.views import APIView
from api.serializer import (
    CommentCreateSerializer, ContentPresenceSerializer, ContentReportSerializer,
    PostSerializer, PostSubmissionSerializer,
)
from rest_framework.response import Response
from api.models import Comment, ContentReport, Post
from django.db import transaction
from django.shortcuts import get_object_or_404
from api.throttles import SubmissionThrottle
from genai.helpers import InvalidModerationResponse, check_content
from api.post_queue import fetch_submission_job, moderate_post, post_queue

class PostPagination(CursorPagination):
    page_size = 20
    ordering = "-id"


class PostList(generics.ListCreateAPIView):
    queryset = Post.objects.all().order_by('-id')
    serializer_class = PostSerializer
    pagination_class = PostPagination
    throttle_classes = [SubmissionThrottle]

    def create(self, request, *args, **kwargs):
        serializer = PostSubmissionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        submission_id = serializer.validated_data.get("submission_id")
        content = serializer.validated_data["post_content"]
        try:
            queue = post_queue()
            if submission_id is None:
                # Older clients can still submit without a retry key.
                submission_id = uuid4()
                self.enqueue(queue, submission_id, content)
            else:
                with queue.connection.lock(
                    f"opinion-submit:{submission_id}", timeout=60, blocking_timeout=3,
                ):
                    published_content = Post.objects.filter(
                        moderation_job_id=submission_id,
                    ).values_list("post_content", flat=True).first()
                    job = fetch_submission_job(queue, submission_id) if published_content is None else None
                    original = published_content if job is None else job.args[0]
                    if original is None:
                        self.enqueue(queue, submission_id, content)
                    elif original != content:
                        return Response(
                            {"message": "This submission ID already belongs to a different opinion."},
                            status=status.HTTP_409_CONFLICT,
                        )
        except RedisError:
            return Response(
                {"message": "The moderation queue is unavailable. Please try again shortly."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(
            {
                "submission_id": submission_id,
                "status": "pending",
                "message": "Opinion submitted for review.",
            },
            status=status.HTTP_202_ACCEPTED,
        )


    @staticmethod
    def enqueue(queue, submission_id, content):
        queue.enqueue(
            moderate_post,
            content,
            job_id=str(submission_id),
            job_timeout=30,
            ttl=300,
            result_ttl=3600,
            failure_ttl=3600,
            description="Moderate an opinion",
        )


class PostSubmissionStatus(APIView):
    def get(self, request, submission_id):
        published_id = Post.objects.filter(moderation_job_id=submission_id).values_list("id", flat=True).first()
        if published_id is not None:
            return Response({"status": "published", "message": "Your opinion was published.", "post_id": published_id})

        try:
            queue = post_queue()
            job = fetch_submission_job(queue, submission_id)
            if job is None:
                return self.expired()
            job_status = job.get_status()
            if job_status == JobStatus.FINISHED:
                result = job.return_value()
                if result and result["status"] == "published":
                    if Post.objects.filter(moderation_job_id=submission_id).exists():
                        return Response(result)
                    return Response({"status": "removed", "message": "This opinion was removed."})
                return Response(result or {
                    "status": "failed",
                    "message": "The moderation result is unavailable.",
                })
            if job_status in (JobStatus.FAILED, JobStatus.STOPPED, JobStatus.CANCELED):
                return Response({"status": "failed", "message": "The moderation check could not finish. Please try again."})
        except NoSuchJobError:
            return self.expired()
        except RedisError:
            return Response(
                {"message": "Could not check the submission status. Please try again shortly."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        return Response({"status": "pending"})

    @staticmethod
    def expired():
        return Response(
            {"status": "expired", "message": "This submission has expired or could not be found."},
            status=status.HTTP_404_NOT_FOUND,
        )

all_post_view = PostList.as_view()

class CommentCreateView(generics.CreateAPIView):
    serializer_class = CommentCreateSerializer
    throttle_classes = [SubmissionThrottle]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            result = check_content(serializer.validated_data["comment_content"])
        except (APIError, InvalidModerationResponse):
            return Response(
                {"message": "Content moderation is temporarily unavailable. Please try again shortly."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if result is None:
            return Response(
                {"message": "Content moderation is unavailable. Set GROQ_API_KEY and restart Django."},
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )
        if result["accepted"] == 0:
            return Response(
                {"code": "content_rejected", "message": "Your comment did not meet the community guidelines."},
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )

        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


comment_create_view = CommentCreateView.as_view()


class CommentPagination(PostPagination):
    page_size = 30


class CommentListView(generics.ListAPIView):
    serializer_class = CommentCreateSerializer
    pagination_class = CommentPagination

    def get_queryset(self):
        post_id = self.kwargs["post_id"]
        get_object_or_404(Post.objects.only("id"), pk=post_id)
        return Comment.objects.filter(post_id=post_id)


class ContentPresenceView(APIView):
    def get(self, request, post_id=None):
        serializer = ContentPresenceSerializer(data={"ids": request.query_params.getlist("id")})
        serializer.is_valid(raise_exception=True)
        content = Post.objects.all() if post_id is None else Comment.objects.filter(post_id=post_id)
        return Response({"ids": list(content.filter(
            pk__in=serializer.validated_data["ids"],
        ).values_list("pk", flat=True))})


class ContentReportView(APIView):
    throttle_classes = [SubmissionThrottle]

    @transaction.atomic
    def post(self, request, post_id):
        serializer = ContentReportSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        post = get_object_or_404(Post.objects.select_for_update().only("id"), pk=post_id)
        comment = None
        if "comment_id" in serializer.validated_data:
            comment = get_object_or_404(
                Comment.objects.select_for_update().only("id"),
                pk=serializer.validated_data["comment_id"], post_id=post_id,
            )
        ContentReport.objects.create(post=post, comment=comment, reason=serializer.validated_data["reason"])
        return Response(status=status.HTTP_201_CREATED)


comment_list_view = CommentListView.as_view()
