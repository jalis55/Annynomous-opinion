from django.core.management.base import BaseCommand, CommandError
from redis.exceptions import RedisError
from rq import Worker

from api.post_queue import post_queue


class Command(BaseCommand):
    help = "Process queued post moderation jobs."

    def handle(self, *args, **options):
        try:
            queue = post_queue(worker=True)
            Worker([queue], connection=queue.connection, serializer=queue.serializer).work()
        except RedisError as error:
            raise CommandError("Could not connect to Redis. Check REDIS_URL.") from error
