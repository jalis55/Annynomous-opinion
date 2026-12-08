from uuid import uuid4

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

def moderation_error(content, subject):
    try:
        result = check_content(content)
    except (APIError, InvalidModerationResponse):
        result = None
    if result is None:
        return Response(
            {"message": "Content moderation is temporarily unavailable. Please try again shortly."},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    if result["accepted"] == 0:
        return Response(
            {"code": "content_rejected", "message": f"Your {subject} did not meet the community guidelines."},
            status=status.HTTP_422_UNPROCESSABLE_ENTITY,
        )
    return None


def published_opinion(post):
    return {
        "status": "published",
        "message": "Your opinion was published.",
        "post_id": post.pk,
        "submission_id": post.moderation_job_id,
    }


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
        submission_id = serializer.validated_data.get("submission_id") or uuid4()
        content = serializer.validated_data["post_content"]
        post = Post.objects.filter(moderation_job_id=submission_id).first()
        created = False
        if post is None:
            if error := moderation_error(content, "opinion"):
                return error
            post, created = Post.objects.get_or_create(
                moderation_job_id=submission_id,
                defaults={"post_content": content},
            )

        if post.post_content != content:
            return Response(
                {"message": "This submission ID already belongs to a different opinion."},
                status=status.HTTP_409_CONFLICT,
            )
        return Response(
            published_opinion(post),
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class PostSubmissionStatus(APIView):
    def get(self, request, submission_id):
        post = Post.objects.filter(moderation_job_id=submission_id).first()
        if post is not None:
            return Response(published_opinion(post))
        return Response(
            {"status": "expired", "message": "This submission could not be found."},
            status=status.HTTP_404_NOT_FOUND,
        )


all_post_view = PostList.as_view()

class CommentCreateView(generics.CreateAPIView):
    serializer_class = CommentCreateSerializer
    throttle_classes = [SubmissionThrottle]

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if error := moderation_error(serializer.validated_data["comment_content"], "comment"):
            return error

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
