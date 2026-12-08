from rest_framework import serializers

from api.models import Comment, Post


class PostSerializer(serializers.ModelSerializer):
    post_content = serializers.CharField(max_length=350)

    class Meta:
        model = Post
        fields = ["id", "post_content", "created_at"]
        read_only_fields = ("id", "created_at")


class CommentCreateSerializer(serializers.ModelSerializer):
    comment_content = serializers.CharField(max_length=1000)

    class Meta:
        model = Comment
        fields = ["id", "post", "parent", "comment_content", "created_at"]
        read_only_fields = ("id", "created_at")

    def validate(self, attrs):
        parent = attrs.get("parent")
        if parent is not None:
            if parent.post_id != attrs["post"].pk:
                raise serializers.ValidationError({"parent": "Choose a comment on this post."})
            if parent.parent_id is not None:
                raise serializers.ValidationError({"parent": "Replies can only be added to top-level comments."})
        return attrs


class PostSubmissionSerializer(PostSerializer):
    submission_id = serializers.UUIDField(write_only=True, required=False)

    class Meta(PostSerializer.Meta):
        fields = [*PostSerializer.Meta.fields, "submission_id"]


class ContentReportSerializer(serializers.Serializer):
    reason = serializers.CharField(max_length=500)
    comment_id = serializers.IntegerField(min_value=1, required=False)


class ContentPresenceSerializer(serializers.Serializer):
    ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1), max_length=100,
    )
