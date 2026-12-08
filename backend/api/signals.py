from asyncio import wait_for

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from .models import Comment, Post
from .serializer import CommentCreateSerializer, PostSerializer


def broadcast_after_commit(group, event, using):
    async def send():
        await wait_for(get_channel_layer().group_send(group, event), timeout=5)

    def broadcast():
        async_to_sync(send)()

    transaction.on_commit(broadcast, using=using, robust=True)


@receiver(post_save, sender=Post)
def broadcast_post(sender, instance, created, using, **kwargs):
    if created:
        broadcast_after_commit(
            "homepage",
            {"type": "post_created", "post": PostSerializer(instance).data},
            using,
        )


@receiver(post_save, sender=Comment)
def broadcast_comment(sender, instance, created, using, **kwargs):
    if created:
        broadcast_after_commit(
            f"post_{instance.post_id}",
            {"type": "comment_created", "comment": CommentCreateSerializer(instance).data},
            using,
        )


@receiver(post_delete, sender=Post)
def broadcast_post_deleted(sender, instance, using, **kwargs):
    broadcast_after_commit(
        "homepage", {"type": "post_deleted", "id": instance.pk}, using,
    )


@receiver(post_delete, sender=Comment)
def broadcast_comment_deleted(sender, instance, using, **kwargs):
    broadcast_after_commit(
        f"post_{instance.post_id}", {"type": "comment_deleted", "id": instance.pk}, using,
    )
