
from django.urls import path
from api.views import (
    ContentPresenceView, ContentReportView, PostSubmissionStatus,
    all_post_view, comment_create_view, comment_list_view,
)

urlpatterns = [
    path("posts/presence/", ContentPresenceView.as_view(), name="post-presence"),
    path("posts/<int:post_id>/reports/", ContentReportView.as_view(), name="content-report"),
    path("comments/<int:post_id>/presence/", ContentPresenceView.as_view(), name="comment-presence"),
    path('posts/',all_post_view,name='create_retreive_post'),
    path('posts/submissions/<uuid:submission_id>/', PostSubmissionStatus.as_view(), name='post-submission-status'),
    path('comments/add/',comment_create_view,name='add-comments'),
    path('comments/<int:post_id>/', comment_list_view, name='comment_list'),
]